// Interface candidate : aucun appel d'écriture avant aperçu et confirmation.
const fields='id,version,title,type,country,city,venue,start_date,end_date,official_url,canonical_origin_url,description,workflow_status,duplicate_event_id,submitted_event_id';
const norm=v=>String(v??'').trim();
const sourceOf=c=>norm(c.official_url??c.canonical_origin_url);
const sourceOk=u=>/^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}\/[A-Za-z0-9._~%/-]+$/.test(u)&&!/%(?:00|0a|0d|2f|5c|3f|23|40)/i.test(u)&&!u.includes('..');
export const transferable=c=>['review','ready'].includes(c.workflow_status)&&!c.submitted_event_id&&!c.duplicate_event_id&&!/déjà publié\s*:/i.test(c.description??'')&&!!norm(c.venue)&&sourceOk(sourceOf(c));
export function createTransferPanel({client,stillActive,onSuccess}){
 const el=(tag,text='')=>{const x=document.createElement(tag);x.textContent=text;return x};
 const button=(text)=>{const x=el('button',text);x.type='button';return x};
 const panel=el('dialog');panel.className='watch-transfer';panel.setAttribute('aria-labelledby','watch-transfer-title');document.body.append(panel);
 let revision=0,current=null,preview=null,busy=false;
 const clear=()=>{revision++;current=null;preview=null;busy=false;if(panel.open)panel.close();panel.replaceChildren()};
 panel.addEventListener('cancel',e=>{e.preventDefault();clear()}); 
 function alive(r){return r===revision&&stillActive()&&panel.open}
 function errorText(error){
  if(error?.code==='PT403'||error?.code==='42501')return 'Session ou rôle administrateur non autorisé. Aucun nouveau transfert.';
  if(error?.code==='PT409')return 'La fiche a changé ou un doublon est détecté. Fermez puis actualisez le registre.';
  if(error?.code==='PT422')return 'Champs incomplets ou non conformes. Vérifiez le lieu, la source, le texte et la preuve.';
  return 'Résultat indisponible. Actualisez le registre avant toute nouvelle tentative.';
 }
 function open(c){
  clear();let r=revision;let h=el('h2','Préparer un brouillon privé');h.id='watch-transfer-title';const status=el('p','Lecture de la fiche…');status.setAttribute('role','status');
  const close=button('Fermer');close.onclick=clear;panel.append(h,status,close);panel.showModal();
  void (async()=>{
   try{
    const response=await client.from('admin_watch_candidates').select(fields).eq('id',c.id).limit(1);
    if(!alive(r))return;if(response.error||response.data?.length!==1)throw Error('Fiche indisponible');
    current=response.data[0];if(!transferable(current)){
     status.textContent='Transfert indisponible : fiche déjà traitée, doublon signalé, lieu ou URL exacte manquante.';return
    }
    const a=current, source=sourceOf(a);h.textContent=a.title??'Préparer un brouillon privé';
    const facts=el('p',[a.start_date,a.end_date,a.city,a.country,a.venue].filter(Boolean).join(' · '));
    const type=el('p','Type : '+a.type+(a.type==='Rencontre'?' → Autre dans le registre V12':''));
    const link=el('a',source);link.href=source;link.target='_blank';link.rel='noopener noreferrer';
    const note=el('details');note.append(el('summary','Historique de veille (privé)'),el('pre',a.description??'Aucune note.'));
    const form=el('div');form.className='watch-transfer-fields';
    function field(label,tag,max,placeholder){
     const l=el('label',label),v=el(tag);v.maxLength=max;v.placeholder=placeholder;l.append(v);form.append(l);return v
    }
    const rg=field('Région / territoire (obligatoire)','input',150,'Ex. Bretagne, Wallonie, Vaud');
    const hour=field('Horaire confirmé (facultatif, HH:MM)','input',5,'Ex. 10:00');
    const body=field('Texte public (sans URL ni notes privées)','textarea',6000,'Rédiger uniquement le texte destiné à la fiche publique.');
    const proof=field('Preuve privée (5 à 1000 caractères)','textarea',1000,'Détail vérifié, source, date et éventuelles réserves.');
    const notes=String(a.description??'').split(/Contrôle de complétude du \d{2}\/\d{2}\/\d{4} : /);const recent=notes.at(-1);
    if(notes.length>1&&recent?.length>=5&&recent.length<=1000)proof.value=recent.trim();
    const actions=el('div');actions.className='watch-transfer-actions';
    const plan=button('Prévisualiser sans créer'),commit=button('Créer le brouillon privé');commit.disabled=true;
    const review=el('div');review.className='watch-transfer-preview';review.setAttribute('aria-live','polite');review.hidden=true;
    const privacy=el('p','La preuve reste privée ; aucune validation ni publication automatique.');
    function args(){return {p_id:a.id,p_version:a.version,p_region:norm(rg.value),p_heure:norm(hour.value)||null,p_texte:norm(body.value),p_preuve:norm(proof.value)}}
    const invalidate=()=>{preview=null;review.hidden=true;review.replaceChildren();commit.disabled=true};
    for(const input of [rg,hour,body,proof])input.addEventListener('input',invalidate);
    function toggle(value){busy=value;for(const x of [rg,hour,body,proof,plan,close])x.disabled=value;commit.disabled=value||!preview}
    plan.onclick=async()=>{
     if(busy||!alive(r))return;invalidate();const p=args();
     if(!p.p_region||!p.p_texte||p.p_preuve.length<5||p.p_preuve.length>1000||(p.p_heure&&!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(p.p_heure))){status.textContent='Complétez la région, le texte et la preuve ; horaire HH:MM ou vide.';return}
     toggle(true);status.textContent='Contrôle du brouillon…';try{
      const res=await client.rpc('v12_veille_candidat_transferer',{...p,p_confirme:false,p_empreinte:null});
      if(!alive(r))return;if(res.error)throw res.error;
      const v=res.data;if(v?.confirme!==false||typeof v.empreinte!=='string'||!v.texte_public)throw Error('Aperçu inattendu');
      preview={args:p,hash:v.empreinte};review.replaceChildren(el('h3','Aperçu du texte public'),el('p',v.titre+' · '+v.type_registre),el('pre',v.texte_public),el('p','Source publique : '+v.source),el('p','La preuve privée n’est pas incluse.'));review.hidden=false;status.textContent='Aperçu prêt. Relisez puis confirmez.';
     }catch(e){if(alive(r)){invalidate();status.textContent=errorText(e)}}finally{if(alive(r))toggle(false)}
    }
    commit.onclick=async()=>{
     if(busy||!alive(r)||!preview)return;
     const snapshot=preview;if(JSON.stringify(snapshot.args)!==JSON.stringify(args())){invalidate();status.textContent='Le formulaire a changé : refaites l’aperçu.';return}
     toggle(true);status.textContent='Création du brouillon privé…';
     try{
      const res=await client.rpc('v12_veille_candidat_transferer',{...snapshot.args,p_confirme:true,p_empreinte:snapshot.hash});
      if(!alive(r))return;if(res.error)throw res.error;
      if(res.data?.confirme!==true||!res.data?.id)throw Error('Résultat inattendu');
      const result=res.data;clear();await onSuccess(result);
     }catch(e){if(alive(r)){invalidate();status.textContent=errorText(e)}}finally{if(alive(r))toggle(false)}
    }
    actions.append(plan,commit,close);panel.replaceChildren(h,facts,type,link,note,form,privacy,status,review,actions);status.textContent='Choisissez les informations vérifiées. Rien n’est créé à ce stade.';
   }catch(e){if(alive(r))status.textContent='Impossible de lire la candidature. Actualisez.'}
  })()
 }
 return {open,clear,panel};
}
