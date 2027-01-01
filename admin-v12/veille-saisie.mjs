// Saisie humaine générique, réutilisation exclusive de l'aperçu/validation du lot V12.
export const manualFields=[
 ['titre','Titre','text',180],['type','Type','select',['Dédicace','Salon','Festival','Autre']],['pays','Pays','select',['FR','BE','CH','LU','MC']],['region','Région / territoire','text',150],['commune','Commune','text',90],['debut','Date de début','date'],['fin','Date de fin (facultative)','date'],['lieu','Lieu','text',180],['heure','Horaire (facultatif)','time'],['description','Présentation publique','textarea',6000],['source','URL officielle de l’annonce','url',1000],['preuve','Preuve privée (non publiée)','textarea',1000]
];
const annonce=/^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}\/[A-Za-z0-9._~%/-]+$/;
const normDate=s=>{const d=new Date(s+'T00:00:00Z');return /^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
export function buildManualEntry(values,day){
 const x=Object.fromEntries(manualFields.map(([key])=>[key,String(values[key]??'').trim()]));
 if(x.titre.length<3||x.titre.length>180||!['Dédicace','Salon','Festival','Autre'].includes(x.type)||!['FR','BE','CH','LU','MC'].includes(x.pays)||!x.region||x.region.length>150||!x.commune||x.commune.length>90||!x.lieu||x.lieu.length>180||x.description.length>6000||x.preuve.length<5||x.preuve.length>1000)throw Error('Compléter les champs et la preuve privée.');
 if(!normDate(x.debut)||x.debut<day||(x.fin&&(!normDate(x.fin)||x.fin<x.debut))||(x.heure&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(x.heure)))throw Error('Vérifier la date et l’horaire annoncés.');
 if(!annonce.test(x.source)||x.source.length>1000||/%(00|0a|0d|2f|5c|3f|23|40)/i.test(x.source)||x.source.includes('..'))throw Error('URL HTTPS officielle de l’annonce, sans paramètres ni identifiants.');
 const publi=[x.titre,x.commune,x.region,x.lieu,x.description].join(' ');
 if(/https?:\/\/|@|[<>]|note\s+interne|preuve\s+privée/i.test(publi)||publi.toLowerCase().includes(x.preuve.toLowerCase()))throw Error('Séparer la preuve privée du texte public.');
 for(const field of ['fin','heure','description'])if(!x[field])x[field]=null;
 return x;
}
const el=(tag,txt='')=>{const e=document.createElement(tag);e.textContent=txt;return e};
const parisDay=()=>new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function mountSingleEntry({mount,lot,onChange,stillActive}){
 const details=el('details');details.id='saisie-generique';details.append(el('summary','Saisir une rencontre vérifiée sans JSON'));
 const fieldset=el('fieldset');fieldset.setAttribute('aria-label','Saisie manuelle générique');fieldset.append(el('p','Préparation manuelle : librairie, salon ou autre source officielle. Aucun téléchargement ; aucune création avant prévisualisation et confirmation du lot.'));
 const fields=el('div');fields.className='colonnes';const inputs={};
 for(const [key,name,type,options] of manualFields){const lab=el('label',name);const input=el(type==='select'?'select':type==='textarea'?'textarea':'input');input.id='single-'+key;lab.htmlFor=input.id;if(type==='select'){const empty=el('option','Choisir');empty.value='';input.append(empty);for(const v of options){const o=el('option',v);o.value=v;input.append(o)}}else if(type!=='textarea')input.type=type;if(Number.isInteger(options))input.maxLength=options;if(key==='fin'||key==='heure'||key==='description'){}else input.required=true;lab.append(input);fields.append(lab);inputs[key]=input}
 const add=el('button','Ajouter au lot à prévisualiser');add.type='button';const msg=el('p');msg.setAttribute('role','status');fieldset.append(fields,add,msg);details.append(fieldset);mount.before(details);
 function reset(){for(const x of Object.values(inputs))x.value='';msg.textContent='';details.open=false;fieldset.disabled=false;}
 add.onclick=()=>{if(!stillActive()||fieldset.disabled)return;try{const entry=buildManualEntry(Object.fromEntries(Object.entries(inputs).map(([k,x])=>[k,x.value])),parisDay());let list=[];if(lot.value.trim()){list=JSON.parse(lot.value);if(!Array.isArray(list))throw Error('Le lot existant n’est pas un tableau ; corriger avant d’ajouter.');if(list.length>=20)throw Error('Lot maximum de 20 rencontres.');}lot.value=JSON.stringify([...list,entry],null,2);onChange();reset();msg.textContent='Rencontre ajoutée au lot : prévisualiser avant de créer le brouillon privé.';details.open=true;}catch(e){msg.textContent=e instanceof SyntaxError?'JSON existant invalide : aucun remplacement effectué.':e.message}}
 return {clear:reset,setBusy:v=>{fieldset.disabled=v}};
}
