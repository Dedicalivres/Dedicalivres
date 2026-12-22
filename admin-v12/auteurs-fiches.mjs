import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id);
const client=window.getDedicalivresSupabaseClient?.();
const add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
let gen=0,sel=0,page=0,filter='';
function clear(){++gen;++sel;q('fiches').replaceChildren();q('edition').replaceChildren();q('precedent').hidden=q('suivant').hidden=true;}
async function admin(){
 if(!client)throw Error('Registre indisponible.');
 const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Ouvre ta session ADMIN habituelle dans V11.');
 const r=await client.rpc('v12_auteurs_fiches_mode',{});if(r.error||r.data!==true)throw Error('Édition V12 fermée ou accès non autorisé. Utilise V11.');
}
async function charger(i=0,query=filter,msg=''){
 clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;
 try{
  await admin();if(g!==gen)return;
  let p=client.from('authors').select('id,pseudo,slug,bio,location,website,shop_url,updated_at,created_at,published,publication_ready').is('merged_into',null).eq('published',false).eq('publication_ready',false);
  if(query)p=p.ilike('pseudo','%'+query.replace(/[%_\\]/g,'')+'%');
  const {data,error}=await p.order('pseudo').order('id').range(i*20,i*20+20);if(g!==gen)return;
  if(error||!Array.isArray(data))throw Error('Liste indisponible.');
  if(!data.length&&i>0)return charger(i-1,query);
  page=i;filter=query;q('statut').textContent=msg||(data.length?'Fiches en préparation · page '+(i+1):'Aucune fiche correspondante.');
  q('precedent').hidden=!i;q('suivant').hidden=data.length<=20;
  for(const row of data.slice(0,20)){const card=add(q('fiches'),'article');card.className='fiche';add(card,'h2',row.pseudo||'Sans nom');add(card,'p',row.location||'Localisation non renseignée');const b=add(card,'button','Modifier la fiche');b.type='button';b.onclick=()=>ouvrir(row,g);}
 }catch(e){if(gen===g)q('statut').textContent=e.message;}finally{if(gen===g)q('actualiser').disabled=false;}
}
function ouvrir(row,g){
 if(g!==gen)return;const s=++sel,alive=()=>g===gen&&s===sel;const panel=q('edition');panel.replaceChildren();add(panel,'h2',row.pseudo);add(panel,'p','La fiche restera non publiée et reviendra à relire si tu la modifies.');
 const form=add(panel,'form');form.className='fiche';
 function field(label,name,max,tag='input'){const el=add(add(form,'label',label),tag);el.maxLength=max;el.value=row[name]??'';return el}
 const bio=field('Biographie','bio',5000,'textarea');bio.rows=6;const location=field('Localisation','location',200);const website=field('Site officiel','website',500);website.type='url';const shop=field('Boutique','shop_url',500);shop.type='url';
 const status=add(form,'p');status.setAttribute('role','status');const save=add(form,'button','Enregistrer en préparation');save.type='submit';
 form.onsubmit=async ev=>{ev.preventDefault();if(!alive()||save.disabled)return;if(!confirm('Enregistrer uniquement ces informations, sans publier ?'))return;save.disabled=true;status.textContent='Enregistrement…';try{await admin();if(!alive())return;const r=await client.rpc('v12_auteurs_fiche_modifier',{p_id:row.id,p_lu:row.updated_at||row.created_at,p_bio:bio.value,p_location:location.value,p_website:website.value,p_shop_url:shop.value});if(!alive())return;if(r.error?.code==='PT409'){status.textContent='Cette fiche a changé ou est prête/publiée. Copie tes modifications avant d’actualiser.';return;}if(r.error||typeof r.data!=='boolean')throw Error('Enregistrement non confirmé. Vérifie la fiche avant de réessayer.');await charger(page,filter,r.data?'Fiche enregistrée ; à relire.':'Aucun changement.');}catch(e){if(alive())status.textContent=e.message;}finally{if(alive())save.disabled=false;}};
 panel.scrollIntoView({block:'nearest'});
}
q('actualiser').onclick=()=>charger(0,q('recherche').value.trim());q('recherche').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();void charger(0,q('recherche').value.trim());}};
q('precedent').onclick=()=>charger(page-1);q('suivant').onclick=()=>charger(page+1);
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void charger(page);},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void charger(page);else clear()});void charger();
