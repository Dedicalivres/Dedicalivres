import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
let gen=0,sel=0,page=0,filter='';
function clear(){++gen;++sel;q('fiches').replaceChildren();q('edition').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;q('nouveau').disabled=true;}
async function admin(g){
 if(!client)throw Error('Registre indisponible.');const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Connexion ADMIN requise.');const id=u.data.user.id;
 const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1),latest=await client.auth.getUser();if(g!==gen)return false;if(r.error||!r.data?.some(row=>row.user_id===id)||latest.data?.user?.id!==id)throw Error('Rôle administrateur requis.');return true;
}
async function charger(i=0,query=filter,msg=''){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  if(!await admin(g)||g!==gen)return;let p=client.from('authors').select('id,pseudo,slug,profile_type,avatar_url,validated,updated_at,created_at').is('merged_into',null).eq('published',false).eq('publication_ready',false);
  if(query)p=p.ilike('pseudo','%'+query.replace(/[%_\\]/g,'')+'%');
  const {data,error}=await p.order('pseudo').order('id').range(i*20,i*20+20);if(g!==gen)return;
  if(error||!Array.isArray(data))throw Error('Liste indisponible.');if(!data.length&&i>0)return charger(i-1,query);
  page=i;filter=query;q('nouveau').disabled=false;q('statut').textContent=msg||(data.length?'Identités en préparation · page '+(i+1):'Aucun profil correspondant.');
  q('precedent').hidden=!i;q('suivant').hidden=data.length<=20;
  for(const row of data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.pseudo||'Sans nom');add(card,'p',row.validated?'Identité validée':'Identité à vérifier');const b=add(card,'button','Modifier l’identité');b.type='button';b.onclick=()=>ouvrir(row,g);}
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
const slugify=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,160);
function ouvrir(row,g){
 if(g!==gen)return;const s=++sel,alive=()=>g===gen&&s===sel,panel=q('edition');panel.replaceChildren();const creation=!row.id;add(panel,'h2',creation?'Nouveau profil privé':row.pseudo);add(panel,'p','Aucune publication automatique. L’adresse publique existante reste inchangée.');
 const form=add(panel,'form');form.className='fiche';function field(label,name,max){const el=add(add(form,'label',label),'input');el.maxLength=max;el.value=row[name]??'';return el}
 const pseudo=field('Nom public / pseudonyme','pseudo',160);pseudo.required=true;pseudo.minLength=2;
 const slug=field('Adresse de profil (slug)','slug',160);slug.required=true;slug.readOnly=!creation;if(creation){pseudo.oninput=()=>{if(!slug.dataset.manual)slug.value=slugify(pseudo.value)};slug.oninput=()=>slug.dataset.manual='1';slug.pattern='[a-z0-9]+(-[a-z0-9]+)*'}
 const type=add(add(form,'label','Type de profil'),'select');for(const [v,l] of [['','Non défini'],['author','Auteur/autrice'],['artist_author','Artiste-auteur'],['hybrid','Hybride']]){const opt=add(type,'option',l);opt.value=v;opt.selected=(row.profile_type||'')===v;}
 const avatar=field('Lien HTTPS du portrait autorisé (facultatif)','avatar_url',1000);avatar.type='url';const droit=add(add(form,'label','Je confirme disposer du droit d’utiliser ce nouveau portrait.'),'input');droit.type='checkbox';
 const valide=add(add(form,'label','Identité vérifiée'),'input');valide.type='checkbox';valide.checked=!creation&&row.validated===true;valide.disabled=creation;
 if(!creation)pseudo.oninput=()=>{if(pseudo.value.trim()!==row.pseudo){valide.checked=false;valide.disabled=true;}else valide.disabled=false;};
 const status=add(form,'p');status.setAttribute('role','status');const save=add(form,'button',creation?'Créer le profil privé':'Enregistrer l’identité');save.type='submit';
 form.onsubmit=async ev=>{ev.preventDefault();if(!alive()||save.disabled)return;if(avatar.value.trim()&&avatar.value.trim()!==(row.avatar_url||'')&&!droit.checked){status.textContent='Confirme le droit du nouveau portrait.';return;}if(!confirm(creation?'Créer un profil privé non validé ?':'Enregistrer l’identité sans publier ?'))return;save.disabled=true;status.textContent='Enregistrement…';try{if(!await admin(g)||!alive())return;const r=await client.rpc('v12_auteurs_identite_enregistrer',{p_id:row.id||null,p_lu:row.updated_at||row.created_at||null,p_pseudo:pseudo.value,p_slug:slug.value,p_type:type.value,p_avatar:avatar.value,p_valide:valide.checked&&!creation,p_droit_photo:droit.checked});if(!alive())return;if(r.error?.code==='PT409'){status.textContent='Conflit ou doublon : aucune écriture confirmée. Vérifie le registre avant de continuer.';return;}if(r.error||typeof r.data!=='string')throw Error('Enregistrement non confirmé. Vérifie la fiche avant de réessayer.');await charger(page,filter,creation?'Profil privé créé.':'Identité enregistrée ; à relire avant publication.');}catch(e){if(alive())status.textContent=e.message;}finally{if(alive())save.disabled=false;}};
 panel.scrollIntoView({block:'nearest'});
}
q('nouveau').onclick=()=>ouvrir({},gen);q('actualiser').onclick=()=>charger(0,q('recherche').value.trim());q('recherche').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();void charger(0,q('recherche').value.trim());}};
q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);});void charger();
