import {suivreIdentite} from './session-events.mjs';
import {convert} from './canva-groupes.mjs';
import {bindHdReview} from './studio-hd.mjs';
import {bindMediaExports} from './communication-exports.mjs';
import {mediaRef} from './communication-media.mjs';
const $=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.();
const paris=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
const fr=new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'});
const stamp=x=>new Date(x+'T00:00:00Z'),iso=x=>x.toISOString().slice(0,10),add=(d,n)=>new Date(d.getTime()+n*86400000);
let generation=0,rows=[],selection=new Set(),sessionId=null,canva=null;
const hdReview=bindHdReview($);
const media=bindMediaExports($,{authorize:async()=>{const g=generation,id=await auth(g);return !!id&&id===sessionId&&g===generation;},range:()=>({du:$('debut').value,au:$('fin').value,critere:$('debut-strict').checked?'date de début dans la période':'rencontres chevauchant la période'})});
function reset(){rows=[];selection.clear();$('liste').replaceChildren();$('legende').value='';$('resultats').textContent='';for(const id of ['tout','rien','copier','csv','csv-canva'])$(id).disabled=true;canva=null;$('canva-statut').textContent='';$('canva-alertes').replaceChildren();hdReview.reset();media.reset();}
function fermer(message){++generation;sessionId=null;reset();$('contenu').hidden=true;$('statut').textContent=message;}
function plage(mode){
 const parts=Object.fromEntries(paris.formatToParts(new Date()).map(x=>[x.type,x.value]));const today=stamp(parts.year+'-'+parts.month+'-'+parts.day),dow=(today.getUTCDay()+6)%7,mon=add(today,-dow);
 const a=mode==='quinzaine'?today:mode==='weekend'?add(mon,5):mon,b=mode==='quinzaine'?add(today,15):add(mon,6);$('debut').value=iso(a);$('fin').value=iso(b);$('debut-strict').checked=mode==='quinzaine';++generation;reset();
}
function dates(r){const a=fr.format(stamp(r.start_date));return r.end_date&&r.end_date!==r.start_date?a+' – '+fr.format(stamp(r.end_date)):a}
function url(r){return 'https://dedicalivres.fr/event.html?id='+encodeURIComponent(r.id)}
function clean(v){return String(v??'').replace(/[\r\n\t]+/g,' ').trim()}
function selected(){return rows.filter(r=>selection.has(r.id))}
function maj(){
 const items=selected();media.update(items);$('legende').value=items.length?['📚 Les rendez-vous littéraires',...items.map(r=>'• '+clean(r.title)+' · '+dates(r)+' · '+[clean(r.city),clean(r.region),clean(r.country_code)].filter(Boolean).join(', ')),'','Retrouvez l’agenda complet : https://www.dedicalivres.fr','','#Dedicalivres #Livre #RencontresLitteraires #AgendaLitteraire #Lecture'].join('\n'):'';
 for(const id of ['copier','csv'])$(id).disabled=!items.length;
 canva=null;$('csv-canva').disabled=true;$('canva-alertes').replaceChildren();$('canva-statut').textContent='';hdReview.reset();
 if(items.length)try{canva=convert(csvData());$('csv-canva').disabled=false;$('canva-statut').textContent=canva.count+' rencontres · '+canva.slides+' diapos · '+canva.warnings.length+' alertes à relire.';for(const warning of canva.warnings){const li=document.createElement('li');li.textContent=(items.find(r=>r.id.toLowerCase()===warning.id)?.title||warning.id)+' · '+warning.raison;$('canva-alertes').append(li)}}catch(e){$('canva-statut').textContent='CSV Canva refusé : '+e.message}
}
async function auth(g){const u=await client?.auth.getUser();if(!u?.data?.user?.id)throw Error('Connexion ADMIN requise.');const id=u.data.user.id;const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1);const latest=await client.auth.getUser();if(g!==generation)return null;if(r.error||!r.data?.some(row=>row.user_id===id)||latest.data?.user?.id!==id)throw Error('Rôle administrateur requis.');return id;}
async function verifier(){const g=++generation;reset();$('contenu').hidden=true;$('statut').textContent='Vérification…';try{sessionId=await auth(g);if(!sessionId||g!==generation)return;$('contenu').hidden=false;$('statut').textContent='Session vérifiée.';}catch(e){if(g===generation)fermer(e.message);}}
async function charger(){
 const g=++generation;reset();$('charger').disabled=true;const a=$('debut').value,b=$('fin').value;
 try{if(!a||!b||a>b)throw Error('Période invalide.');if((stamp(b)-stamp(a))/86400000>31)throw Error('Sélectionne 32 jours maximum.');const id=await auth(g);if(!id||g!==generation)return;
 let search=client.from('events').select('id,title,type,city,region,country_code,start_date,end_date,registration_force_status,image_url').eq('validated',true).eq('rejected',false).lte('start_date',b);search=$('debut-strict').checked?search.gte('start_date',a):search.or('end_date.gte.'+a+',and(end_date.is.null,start_date.gte.'+a+')');const q=await search.order('start_date',{ascending:true}).order('id',{ascending:true}).limit(501);
 const latest=await client.auth.getUser();if(g!==generation)return;if(latest.data?.user?.id!==id)throw Error('Session changée.');if(q.error)throw Error('Agenda indisponible.');if(q.data.length>500)throw Error('Trop de résultats : réduis la période.');
 rows=q.data.filter(r=>r.id&&r.title&&r.start_date&&Number.isFinite(Date.parse(r.start_date))&&(!r.end_date||Number.isFinite(Date.parse(r.end_date))));
 $('resultats').textContent=rows.length+' événement(s) validé(s) dans le registre. Sélectionne ceux à présenter.';for(const id of ['tout','rien'])$(id).disabled=!rows.length;
 $('liste').replaceChildren(...rows.map(r=>{const article=document.createElement('article'),label=document.createElement('label'),check=document.createElement('input'),link=document.createElement('a');check.type='checkbox';check.dataset.event=r.id;check.addEventListener('change',()=>{if(check.checked)selection.add(r.id);else selection.delete(r.id);maj()});label.append(check,document.createTextNode(' '+clean(r.title)+' · '+dates(r)+' · '+[clean(r.city),clean(r.region)].filter(Boolean).join(', ')+(r.registration_force_status==='annule'?' · Inscriptions annulées : vérifier la fiche':'')+(mediaRef(r.image_url)?' · Visuel référencé':' · Visuel indisponible')));link.href=url(r);link.textContent='Voir la fiche';link.target='_blank';link.rel='noopener noreferrer';article.append(label,document.createTextNode(' '),link);return article;}));
 }catch(e){if(g===generation){reset();$('resultats').textContent=e.message;}}finally{$('charger').disabled=false;}
}
function setAll(value){selection.clear();for(const box of $('liste').querySelectorAll('input[type=checkbox]')){box.checked=value;if(value)selection.add(box.dataset.event)}maj();}
function cell(value){let s=clean(value);if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function csvData(){return [['Slide','Titre','Type','Date début','Date fin','Ville','Région','Pays','Lien','Contrôle'],...selected().map((r,i)=>[Math.floor(i/3)+1,r.title,r.type,r.start_date,r.end_date,r.city,r.region,r.country_code,url(r),'Horaires et modifications à vérifier'+(r.registration_force_status==='annule'?' ; Inscriptions annulées : vérifier la fiche':'')])].map(row=>row.map(cell).join(',')).join('\r\n');}
$('session').onclick=verifier;$('charger').onclick=charger;$('semaine').onclick=()=>plage('semaine');$('weekend').onclick=()=>plage('weekend');$('quinzaine').onclick=()=>{plage('quinzaine');void charger()};function nouvellePeriode(){++generation;reset();}
$('debut').onchange=nouvellePeriode;$('fin').onchange=nouvellePeriode;$('debut-strict').onchange=nouvellePeriode;$('tout').onclick=()=>setAll(true);$('rien').onclick=()=>setAll(false);
$('copier').onclick=async()=>{try{await navigator.clipboard.writeText($('legende').value);$('copie').textContent='Légende copiée.';}catch{$('legende').select();$('copie').textContent='Légende sélectionnée ; copie-la manuellement.';}};
function downloadCsv(data,name){const blob=new Blob([data],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);$('copie').textContent='Fichier de données préparé.';}
$('csv').onclick=()=>downloadCsv('\ufeff'+csvData(),'DedicA-Canva-'+$('debut').value+'.csv');
$('csv-canva').onclick=()=>{if(canva)downloadCsv(canva.csv,'DedicA-Canva-3-places-'+$('debut').value+'.csv');};
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;fermer(change==='fermer'?'Connexion requise.':'Vérification de la session…');if(change==='recharger')setTimeout(()=>{if(document.visibilityState==='visible')void verifier()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!sessionId)void verifier()});plage('semaine');void verifier();
