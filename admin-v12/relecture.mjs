import {preparerDecision,libelleDecision,sortieDecision} from './decision.mjs';
const decide=sortieDecision();
const el=(p,t,texte='')=>{const x=document.createElement(t);x.textContent=texte;p.append(x);return x;};
const bouton=(p,t,fn)=>{const a=el(p,'button',t);a.type='button';a.onclick=fn;return a;};
const message={'55000':'Modération suspendue. La V11 reste disponible.','40001':'La fiche a changé. Actualise la file avant de décider.','42501':'Session non autorisée.'};
export function creerRelecture({client,parent,row,etantActif,status,apres}){
 const bloc=el(parent,'section');
 const open=bouton(parent,'Relire la fiche',async()=>{
  if(!etantActif())return;
  open.disabled=true;bloc.replaceChildren();
  try{
   const r=await client.rpc('v12_relire_soumission',{p_id:row.id,p_revision:row.revision});
   if(!etantActif())return;
   if(r.error){status.textContent=message[r.error.code]??'Relecture indisponible.';return;}
   const f=r.data?.length===1?r.data[0]:null;
   if(!f||f.id!==row.id||f.revision!==row.revision){status.textContent='La fiche a changé. Actualise la file.';return;}
   el(bloc,'h3',f.titre??'Fiche sans titre');
   el(bloc,'p',[f.commune,f.debut,f.fin&&f.fin!==f.debut?f.fin:null].filter(Boolean).join(' · '));
   if(f.source_url){try{const url=new URL(f.source_url);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password){const a=el(bloc,'a','Ouvrir la source');a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';}}catch{}}
   const correction=el(bloc,'a','Corriger les informations avant validation');correction.href='/admin-v12/agenda-correction.html?id='+encodeURIComponent(f.id);
   const d=el(el(bloc,'label','Description publique'),'textarea');d.value=f.description??'';d.maxLength=10000;
   const m=el(el(bloc,'label','Motif privé en cas de refus'),'textarea');m.maxLength=500;
   const conf=el(bloc,'section');
   for(const [choix,intitule] of [['validee','Préparer la validation'],['refusee','Préparer le refus']]){
    bouton(bloc,intitule,()=>{
     if(!etantActif())return;
     let prep;try{prep=preparerDecision(f,choix,choix==='validee'?d.value:m.value);}
     catch(e){status.textContent=e.message;return;}
     conf.replaceChildren();
     const lib=libelleDecision(choix);el(conf,'h4',lib.titre);el(conf,'p',lib.impact);
     el(conf,'p',choix==='validee'?prep.p_description:prep.p_motif);
     bouton(conf,'Annuler',()=>conf.replaceChildren());
     const check=bouton(conf,choix==='validee'?'Confirmer la validation':'Confirmer le refus',async()=>{
      if(!etantActif())return;check.disabled=true;
      const r=await decide(client,prep,true);
      if(!etantActif())return;
      if(r.etat==='enregistree'){
       await apres();
       status.textContent=choix==='validee'?'Fiche validée. La publication de la page statique n’est pas confirmée.':'Refus inscrit au journal privé.';
       return;
      }
      if(r.etat==='lecture-seule'){await apres();status.textContent=message['55000'];return;}
      if(r.etat==='a-relire'){await apres();status.textContent=message['40001'];return;}
      status.textContent={'a-corriger':'La description publique ou le motif sont à corriger.',refusee:message['42501'],'non-confirmee':'Décision non confirmée. Actualise la file avant de réessayer.'}[r.etat]??'Décision déjà en cours.';
      if(r.etat==='a-corriger')check.disabled=false;
     });check.focus();
    });
   }
   bouton(bloc,'Fermer la relecture',()=>bloc.replaceChildren());
  }catch{if(etantActif())status.textContent='Relecture indisponible.';}
  finally{open.disabled=false;}
 });
}
