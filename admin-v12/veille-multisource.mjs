import {mountSingleEntry} from './veille-saisie.mjs';
import {suivreIdentite} from './session-events.mjs';
const q=id=>document.getElementById(id),client=window.getDedicalivresSupabaseClient?.(),add=(p,t,s='')=>{const el=document.createElement(t);el.textContent=s;p.append(el);return el};
let gen=0,edition=0,busy=false;
const manual=mountSingleEntry({mount:q('lot').parentNode.querySelector('h2'),lot:q('lot'),onChange:invalider,stillActive:()=>!q('contenu').hidden&&!busy&&document.visibilityState==='visible'});
function clear(){manual.clear();++gen;++edition;q('contenu').hidden=true;q('lot').value='';q('fichier').value='';q('resultats').replaceChildren();q('historique').replaceChildren();q('preuve').replaceChildren();q('message').textContent='';}
async function admin(g){
 if(!client)throw Error('Registre indisponible.');const u=await client.auth.getUser();if(!u.data?.user?.id)throw Error('Connexion ADMIN requise.');const id=u.data.user.id;
 const r=await client.from('admin_users').select('user_id').eq('user_id',id).limit(1),latest=await client.auth.getUser();if(g!==gen)return false;if(r.error||!r.data?.some(row=>row.user_id===id)||latest.data?.user?.id!==id)throw Error('Rôle administrateur requis.');return true;
}
async function liste(g){
 const r=await client.rpc('v12_veille_multi_historique',{p_id:null});if(g!==gen)return;if(r.error||!Array.isArray(r.data))throw Error('Parcours fermé ou historique indisponible.');
 const hist=q('historique');hist.replaceChildren();q('preuve').replaceChildren();
 const aValider=r.data.filter(d=>d.etat==='attente'),valides=r.data.filter(d=>d.etat==='validee'),autres=r.data.filter(d=>!['attente','validee'].includes(d.etat));
 const recent=add(hist,'section');add(recent,'h3','À valider · '+aValider.length);
 if(!aValider.length)add(recent,'p','Aucun import en attente parmi les 100 derniers.');
 const archive=add(hist,'details');add(archive,'summary','Historique validé · '+valides.length);
 if(!valides.length)add(archive,'p','Aucun import validé dans cette liste.');
 const ecarts=add(hist,'details');add(ecarts,'summary','Refusés, absents et autres statuts · '+autres.length);
 if(!autres.length)add(ecarts,'p','Aucun dossier dans cette catégorie.');
 const labels={attente:'À valider',validee:'Validé',refusee:'Refusé',absente:'Absent'};
 const fmt=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
 let fermerPreuve=null;
 for(const d of r.data){
  const groupe=d.etat==='attente'?recent:d.etat==='validee'?archive:ecarts;
  const a=add(groupe,'article');
  add(a,'h4',d.titre);add(a,'p',[d.jour,d.commune,labels[d.etat]||d.etat].join(' · '));
  if(d.cree_le&&!Number.isNaN(Date.parse(d.cree_le)))add(a,'p','Importé le '+fmt.format(new Date(d.cree_le))+' (Paris)');
  const b=add(a,'button','Lire la preuve privée');b.type='button';
  const pane=add(a,'section');pane.id='preuve-import-'+d.id;pane.className='preuve';pane.hidden=true;
  pane.setAttribute('aria-label','Preuve privée');pane.setAttribute('aria-live','polite');
  b.setAttribute('aria-controls',pane.id);b.setAttribute('aria-expanded','false');
  let ticket=0;
  const fermer=()=>{
   ++ticket;pane.hidden=true;pane.replaceChildren();
   b.textContent='Lire la preuve privée';b.setAttribute('aria-expanded','false');
   if(fermerPreuve===fermer)fermerPreuve=null;
  };
  b.onclick=async()=>{
   if(g!==gen)return;
   if(!pane.hidden){fermer();return;}
   fermerPreuve?.();fermerPreuve=fermer;
   const t=++ticket;
   pane.hidden=false;b.textContent='Fermer la preuve';b.setAttribute('aria-expanded','true');
   const st=add(pane,'p','Chargement…');
   const actif=()=>g===gen&&t===ticket&&st.isConnected;
   try{
    if(!await admin(g)||!actif())return;
    const r=await client.rpc('v12_veille_multi_historique',{p_id:d.id});
    if(!actif())return;
    if(r.error||!r.data)throw Error('Preuve indisponible.');
    st.textContent='Preuve privée · '+d.titre;
    if(r.data.source){
     const src=add(pane,'p','Source : ');
     try{
      const url=new URL(r.data.source);
      if(url.protocol!=='https:'||url.username||url.password)throw Error();
      const l=add(src,'a','Ouvrir la source');l.href=url.href;l.target='_blank';l.rel='noopener noreferrer';
      add(src,'span',' · '+url.href);
     }catch{add(src,'span',r.data.source);}
    }
    for(const [label,value] of [['Lieu',r.data.lieu],['Date',r.data.jour],['Heure',r.data.heure],['Preuve',r.data.preuve]])if(value)add(pane,'p',label+' : '+value);
   }catch(e){if(actif())st.textContent=e.message;}
  };
 }
}
async function verifier(){if(busy)return;clear();const g=gen;q('statut').textContent='Vérification…';q('actualiser').disabled=true;try{if(!await admin(g)||g!==gen)return;await liste(g);if(g!==gen)return;q('contenu').hidden=false;q('statut').textContent='Import privé disponible.';}catch(e){if(g===gen)q('statut').textContent=e.message;}finally{if(g===gen)q('actualiser').disabled=false;}}
function invalider(){++edition;q('resultats').replaceChildren();q('message').textContent='';}
q('modele').onclick=()=>{if(busy)return;invalider();q('lot').value=JSON.stringify([{titre:'Exemple fictif à remplacer',type:'Dédicace',pays:'FR',region:'Bretagne',commune:'Ville fictive',debut:'2090-01-01',fin:null,lieu:'Librairie fictive',heure:null,description:'Présentation éditoriale à remplacer.',source:'https://example.org/annonce-fictive',preuve:'Justification privée à remplacer.'}],null,2);q('message').textContent='Modèle fictif : remplace toutes les valeurs par une annonce vérifiée.';};
q('fichier').onchange=async()=>{if(busy)return;invalider();const g=gen,e=edition,f=q('fichier').files[0];if(!f)return;if(f.size>180000){q('message').textContent='Fichier trop volumineux.';return;}try{const t=await f.text();if(g===gen&&e===edition)q('lot').value=t;}catch{if(g===gen)q('message').textContent='Fichier illisible.';}};
q('lot').oninput=invalider;
function bloque(v){busy=v;manual.setBusy(v);for(const id of ['actualiser','modele','fichier','lot','apercu'])q(id).disabled=v;}
function afficher(r,panel){for(const x of r.resultats||[]){const c=add(panel,'article');add(c,'h3',x.titre);add(c,'p',x.etat==='a_creer'?'Prête à entrer dans les soumissions':x.etat==='brouillon'?'Brouillon créé sans publication':'Doublon potentiel : non créé');if(x.texte_public)add(c,'p',x.texte_public);if(x.source)add(c,'p','Lien public de source : '+x.source);if(x.id){const l=add(c,'a','Ouvrir les événements soumis');l.href='/admin-v12/soumissions.html';}}}
q('apercu').onclick=async()=>{if(busy)return;invalider();const g=gen,e=edition,raw=q('lot').value,panel=q('resultats');let parsed;try{parsed=JSON.parse(raw);if(!Array.isArray(parsed)||!parsed.length||parsed.length>20)throw Error();if(parsed.some(x=>x?.titre==='Exemple fictif à remplacer'||x?.source==='https://example.org/annonce-fictive'))throw Error();}catch{q('message').textContent='Un tableau JSON de 1 à 20 fiches réelles est requis ; ne laisse pas le modèle fictif.';return;}bloque(true);q('message').textContent='Contrôle du lot…';
 try{if(!await admin(g)||g!==gen||e!==edition)return;const r=await client.rpc('v12_veille_multi_lot',{p_lot:parsed,p_confirme:false,p_empreinte:null});if(g!==gen||e!==edition)return;if(r.error||!r.data?.empreinte||r.data.confirme)throw Error(r.error?.message||'Aperçu indisponible.');q('message').textContent=r.data.brouillons+' fiche(s) à créer · '+r.data.doublons+' doublon(s) potentiel(s). Aucun brouillon créé.';afficher(r.data,panel);
 if(r.data.brouillons){const b=add(panel,'button','Confirmer la création des brouillons privés');b.type='button';b.onclick=async()=>{if(busy||g!==gen||e!==edition||raw!==q('lot').value||!confirm('Créer ces fiches dans les événements soumis, sans publier ?'))return;bloque(true);b.disabled=true;q('message').textContent='Import en cours…';try{if(!await admin(g)||g!==gen||e!==edition)return;const x=await client.rpc('v12_veille_multi_lot',{p_lot:parsed,p_confirme:true,p_empreinte:r.data.empreinte});if(g!==gen||e!==edition)return;if(x.error||x.data?.confirme!==true)throw Error(x.error?.message||'Import non confirmé. Vérifie la file avant de réessayer.');panel.replaceChildren();afficher(x.data,panel);q('message').textContent=x.data.brouillons+' brouillon(s) créé(s), '+x.data.doublons+' doublon(s) écarté(s). Aucune publication.';await liste(g);}catch(err){if(g===gen&&e===edition){q('message').textContent=err.message+' Vérifie la file avant de réessayer.';}}finally{if(g===gen)bloque(false);}};}
 }catch(err){if(g===gen&&e===edition)q('message').textContent=err.message;}finally{if(g===gen)bloque(false);}
};
q('actualiser').onclick=verifier;
const identity=suivreIdentite();client?.auth.onAuthStateChange?.((ev,session)=>{const change=identity(ev,session);if(change==='ignorer')return;clear();busy=false;bloque(false);const g=gen;q('statut').textContent=change==='fermer'?'Connexion requise.':'Vérification…';if(change==='recharger')setTimeout(()=>{if(g===gen&&document.visibilityState==='visible')void verifier();},0)});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible'){clear();busy=false;bloque(false);q('statut').textContent='Session à revérifier…';}else if(q('contenu').hidden&&!busy)void verifier();});void verifier();
