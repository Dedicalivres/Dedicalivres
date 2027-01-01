import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
const P=new URLSearchParams(location.search), id=P.get('id'), revision=P.get('revision');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,rev=/^\d{1,10}$/;
const labels={attente:'En attente',validee:'Validée',refusee:'Refusée',archivee:'Archivée'};
const fieldLabels={pseudo:'Nom déclaré',participant_type:'Type de profil',organization_name:'Organisation',publisher_name:'Maison d’édition',author_profile_url:'Lien public du profil',author_profile_url_type:'Type du lien profil',book_or_publisher_url:'Livre / éditeur',book_or_publisher_url_type:'Type du lien livre',contact_name:'Contact privé',contact_email:'E-mail privé',presence_verified:'Présence vérifiée',publication_mode:'Mode d’édition',admin_note:'Note complémentaire',website:'Lien historique'};
let gen=0,busy=false;
const clear=()=>{gen++;q('dossier').replaceChildren();};
const errorMsg=code=>code==='PT403'||code==='42501'||code==='PGRST202'?'Correction indisponible : rôle ADMIN ou service requis.':code==='PT409'?'Dossier modifié, ambigu ou en double. Retourne à la liste et actualise.':code==='PT422'?'Correction refusée : contrôle les champs, le nom et la preuve. Aucune modification confirmée.':'Résultat non confirmé. Retourne à la liste avant de réessayer.';
async function charger(){
 clear();const g=gen;q('statut').textContent='Vérification…';
 if(!uuid.test(id||'')||!rev.test(revision||'')){q('statut').textContent='Choisis une déclaration dans Toutes les présences.';return;}
 try{
 const u=await client?.auth.getUser();if(g!==gen)return;const uid=u?.data?.user?.id;if(!uid)throw Error('Connexion ADMIN requise.');
 const r=await client.rpc('v12_presence_correction_lire',{p_id:id,p_revision:revision});if(g!==gen)return;
 if(r.error){q('statut').textContent=errorMsg(r.error.code);return;}
 const again=await client.auth.getUser();if(g!==gen)return;if(again.data?.user?.id!==uid)throw Error('Session changée.');
 const d=r.data;if(!d||d.id!==id||d.revision!==revision||!d.valeurs||typeof d.valeurs!=='object')throw Error('Dossier indisponible.');
 q('statut').textContent='Déclaration ouverte.';render(d,g,uid);
 }catch(e){if(g===gen)q('statut').textContent=e.message;}
}
function render(d,g,uid){
 const panel=q('dossier');add(panel,'h2',d.valeurs.pseudo||'Sans nom');add(panel,'p',[d.rencontre,d.jour,labels[d.etat]].filter(Boolean).join(' · '));
 add(panel,'p',d.auteur_lie?'Profil rattaché : '+d.nom_canonique+' (rattachement conservé).':'Pas de profil rattaché. Ce parcours ne crée aucun auteur.');
 if(!d.modifiable){add(panel,'p','Dossier non modifiable : retrait, refus ou identité à vérifier. Utiliser les parcours de restauration ou de rattachement habituels.');const details=add(panel,'dl');for(const [k,v] of Object.entries(d.valeurs)){if(v===null||v==='')continue;add(details,'dt',fieldLabels[k]||k);add(details,'dd',typeof v==='boolean'?(v?'Oui':'Non'):v);}if(d.note_existante){add(panel,'h3','Note d’origine');const n=add(panel,'p',d.note_existante);n.className='note-origine';}return history(panel,d);}
 const form=add(panel,'form');form.className='correction-form';const grid=add(form,'div');grid.className='correction-grille';const fields={};
 const field=(k,type='text',max=160,opts=null)=>{const label=add(grid,'label',fieldLabels[k]);const el=add(label,opts?'select':'input');el.name=k;if(opts){for(const [v,t] of opts){const o=add(el,'option',t);o.value=v;}}else{el.type=type;if(type!=='checkbox')el.maxLength=max;}
 if(type==='checkbox'){label.className='confirmation';el.checked=d.valeurs[k]===true;}else el.value=d.valeurs[k]??'';fields[k]=el;return el;};
 const opts=(...pairs)=>pairs;const blank=['','Non précisé'];
 const publisher=d.valeurs.participant_type==='publisher';
 field('pseudo');field('participant_type','text',160,publisher?opts(['publisher','Maison d’édition']):opts(['author','Auteur'],['artist_author','Artiste-auteur'],['hybrid','Hybride']));
 if(publisher){field('organization_name');field('contact_name');field('contact_email','email',254);}else{field('publisher_name');field('publication_mode','text',160,opts(['unknown','Non précisé'],['self_published','Autoédité'],['publisher','Édité'],['hybrid','Hybride']));}
 field('author_profile_url','url',500);field('author_profile_url_type','text',160,opts(blank,['site_officiel','Site officiel'],['instagram','Instagram'],['facebook','Facebook'],['linktree','Linktree'],['autre','Autre']));
 if(!publisher){field('book_or_publisher_url','url',500);field('book_or_publisher_url_type','text',160,opts(blank,['boutique_auteur','Boutique auteur'],['page_livre','Page du livre'],['maison_edition','Maison d’édition'],['librairie','Librairie'],['amazon','Amazon'],['autre','Autre']));}
 field('presence_verified','checkbox');
 const source=add(form,'fieldset');add(source,'legend','Preuve et historique');if(d.note_existante){add(source,'h3','Note d’origine (conservée)');const n=add(source,'p',d.note_existante);n.className='note-origine';}
 const lab=add(source,'label','Ajouter une note privée (sans effacer la précédente)');const note=add(lab,'textarea');note.rows=3;note.maxLength=2000;
 const pl=add(source,'label','Référence de la preuve (URL, e-mail ou dossier interne)');const preuve=add(pl,'textarea');preuve.rows=2;preuve.maxLength=1000;preuve.minLength=8;preuve.required=true;
 const conf=add(source,'label','Je confirme avoir vérifié ces données et qu’il s’agit de la même identité et de la même rencontre.');conf.className='confirmation';const check=add(conf,'input');check.type='checkbox';check.required=true;
 const save=add(form,'button','Enregistrer la correction');save.type='submit';save.disabled=true;
 const patch=()=>{const out={};for(const [k,e] of Object.entries(fields)){const v=e.type==='checkbox'?e.checked:e.value.trim()||null;const old=d.valeurs[k]??null;if(v!==old)out[k]=v;}if(note.value.trim())out.note_supplement=note.value.trim();return out;};
 const refresh=()=>{save.disabled=busy||!check.checked||preuve.value.trim().length<8||!Object.keys(patch()).length;};form.addEventListener('input',refresh);form.addEventListener('change',refresh);
 form.onsubmit=async ev=>{ev.preventDefault();refresh();if(g!==gen||save.disabled||!confirm('Enregistrer cette correction sans modifier la décision, les consentements ni le rattachement ?'))return;
 const p=patch();busy=true;for(const e of form.querySelectorAll('input,button,select,textarea'))e.disabled=true;q('statut').textContent='Enregistrement…';
 try{const u=await client.auth.getUser();if(g!==gen)return;if(u.data?.user?.id!==uid){clear();q('statut').textContent='Session changée.';return;}
 const r=await client.rpc('v12_presence_correction_enregistrer',{p_id:d.id,p_revision:d.revision,p_patch:p,p_preuve:preuve.value.trim(),p_confirme:check.checked});if(g!==gen)return;
 if(r.error||r.data!==d.id){q('statut').textContent=errorMsg(r.error?.code);return;}
 clear();q('statut').textContent='Correction enregistrée et journalisée. La décision et le rattachement sont conservés.';const back=add(q('dossier'),'a','Retour aux présences');back.href='./presences-archives.html';
 }catch{if(g===gen)q('statut').textContent='Connexion interrompue ; retourne à la liste avant de réessayer.';}finally{busy=false;}
 };
 history(panel,d);
}
function history(panel,d){const h=add(panel,'section');add(h,'h3','Historique des corrections');if(!d.historique?.length){add(h,'p','Aucune correction journalisée.');return;}
 for(const row of d.historique){const a=add(h,'article');a.className='fiche';add(a,'p',new Date(row.enregistre_le).toLocaleString('fr-FR'));add(a,'p',(row.champs||[]).map(k=>fieldLabels[k]||k).join(' · '));add(a,'p','Preuve : '+row.preuve);}}
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const c=identity(ev,session);if(c==='ignorer')return;clear();busy=false;const g=gen;q('statut').textContent=c==='fermer'?'Connexion requise.':'Vérification…';if(c==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger()},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible'){clear();q('statut').textContent='Dossier masqué.';}else if(!busy)void charger();});void charger();
