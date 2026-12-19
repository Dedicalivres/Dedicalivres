export function suivreIdentite(){
 let identite;
 return (event,session)=>{
  const active=typeof session?.user?.id==='string'?session.user.id:null;
  if(event==='SIGNED_OUT'){identite=null;return 'fermer';}
  if(identite===undefined){identite=active;return 'ignorer';}
  if(identite===active)return 'ignorer';
  identite=active;
  return active?'recharger':'fermer';
 };
}
