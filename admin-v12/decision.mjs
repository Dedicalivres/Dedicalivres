const known=new Set(['validee','refusee']);
export function preparerDecision(fiche, choix, texte){
 if(!fiche||typeof fiche.id!=='string'||typeof fiche.revision!=='string'||!known.has(choix))throw Error('Fiche ou décision incomplète.');
 const value=typeof texte==='string'?texte.trim():'';
 if(!value||value.length>(choix==='validee'?10000:500))throw Error(choix==='validee'?'La description publique est nécessaire.':'Un motif privé de 1 à 500 caractères est nécessaire.');
 return Object.freeze({p_id:fiche.id,p_revision:fiche.revision,p_decision:choix,p_description:choix==='validee'?value:null,p_motif:choix==='refusee'?value:null});
}
export function libelleDecision(choix){
 return choix==='validee'?{titre:'Valider la fiche',impact:'La fiche pourra apparaître dans l’agenda public. La publication de sa page statique reste une opération séparée.'}:
 {titre:'Refuser la fiche',impact:'La fiche n’apparaîtra pas dans l’agenda. Le motif reste dans le journal privé.'};
}
export function sortieDecision(){
 let occupé=false;
 return async(client,preparation,confirmee)=>{
  if(!confirmee)return {etat:'annulee'};
  if(occupé)return {etat:'en-cours'};
  occupé=true;
  try{
   const r=await client.rpc('v12_moderer_soumission',preparation);
   if(r.error){
    const etat={'55000':'lecture-seule','40001':'a-relire','42501':'refusee','23514':'a-corriger'}[r.error.code];
    return {etat:etat??'non-confirmee'};
   }
   const x=r.data?.length===1?r.data[0]:null;
   if(!x||x.id!==preparation.p_id||x.decision!==preparation.p_decision)return {etat:'non-confirmee'};
   return {etat:'enregistree',decision:x.decision};
  }catch{return {etat:'non-confirmee'};}
  finally{occupé=false;}
 };
}
