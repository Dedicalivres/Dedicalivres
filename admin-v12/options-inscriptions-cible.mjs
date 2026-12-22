export function optionsAgenda({el,row,client,box,load}){
 const helper=window.DEDICALIVRES_REGISTRATION;
 const base={p_id:row.id,p_lu:row.updated_at};
 let busy=false;
 function panneau(titre){
  const d=el(box,'details','',{class:'fiche'});
  el(d,'summary',titre);
  return d;
 }
 async function action(zone,fn){
  if(busy)return;
  busy=true;
  const msg=zone.querySelector('[role=status]');
  msg.textContent='Enregistrement…';
  try{
   const {error,data}=await fn();
   if(error?.code==='PT409'){msg.textContent='Fiche modifiée. Saisie conservée. Relisez avant de recommencer.';return}
   if(error?.code==='PT422'){msg.textContent='Vérifie les dates, le profil et le lien HTTPS. La saisie est conservée.';return}
   if(error?.code==='PT403'||error?.code==='42501'){msg.textContent='La session ne permet plus de modifier la fiche. Rien n’a été enregistré.';return}
   if(error||data!==row.id)throw Error();
   await load(false,'Modification enregistrée. Vérifiez le miroir.');
  }catch{msg.textContent='Enregistrement non confirmé. Vérifiez la fiche.'}
  finally{busy=false}
 }
 if(helper.eligibleTypes.has(row.type)){
  const d=panneau('Inscriptions');
  el(d,'p',helper.getStatus(row)?.label||'Aucune période annoncée');
  const f=el(d,'form','',{class:'fiche'});
  function champ(label,type,value){
   return el(el(f,'label',label),'input','',{type,value:value||''});
  }
  const link=champ('Lien d’inscription','url',row.registration_url);
  if(row.registration_enabled&&!String(row.registration_url??'').trim()){
   el(f,'p','Aucun lien direct renseigné. La période peut être conservée sans lien ; ne remplacez pas le formulaire par la page générale du salon.');
  }
  const open=champ('Ouverture','date',row.registration_open_date);
  const end=champ('Échéance','date',row.registration_deadline);
  const profils=Object.entries(helper.audienceLabels).map(([v,label])=>{
   const c=champ(label,'checkbox',v);c.checked=helper.normalizeAudience(row.registration_audience).includes(v);return c;
  });
  const state=el(el(f,'label','État des inscriptions'),'select');
  for(const [value,name] of Object.entries({'':'Automatique',complet:'Complet',cloture:'Clôturé',annule:'Annulé'}))el(state,'option',name,{value});
  state.value=row.registration_force_status||'';
  const note=champ('Note publique','text',row.registration_note);note.maxLength=1000;
  const msg=el(f,'p','',{role:'status'});
  el(f,'button','Enregistrer les inscriptions');
  function save(active){
   const audience=profils.filter(c=>c.checked).map(c=>c.value);
   if(active){
    if(!audience.length){msg.textContent='Choisissez un profil.';return}
    if(open.value&&end.value&&open.value>end.value){msg.textContent='Échéance antérieure à l’ouverture.';return}
    if(link.value){try{const u=new URL(link.value);if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error()}catch{msg.textContent='Saisissez un lien HTTPS valide.';return}}
    if(!link.value&&!open.value&&!end.value&&!state.value){msg.textContent='Précisez une période, un lien ou un état.';return}
   }
   return action(f,()=>client.rpc('v12_agenda_inscription',{...base,p_active:active,p_lien:link.value||null,p_ouverture:open.value||null,p_limite:end.value||null,p_etat:state.value||null,p_profils:audience,p_note:note.value.trim()||null}));
  }
  f.onsubmit=e=>{e.preventDefault();if(confirm('Enregistrer ces inscriptions ? Les informations de la fiche publique pourront être mises à jour.'))save(true)};
  if(row.registration_enabled)el(f,'button','Retirer les inscriptions',{type:'button'}).onclick=()=>{if(confirm('Retirer les informations d’inscription de la fiche publique ?'))save(false)};
 }
 el(box,'a','Gérer les photos dans V11',{href:'/admin-v11.html'});
}
