// Selection stable d'une fiche. Pas de stockage, pas de requête sans garde existante.
export const pages=[['agenda-correction','Correction complète'],['agenda-texte','Texte'],['agenda-dates','Dates'],['agenda-lieux','Lieu'],['agenda-inscriptions','Inscriptions'],['agenda-photo-reference','Photo · référence'],['agenda-photo-upload','Photo · dépôt'],['agenda-archives','Historique']];
export function eventId(search=globalThis.location?.search||''){
 const ids=new URLSearchParams(search).getAll('id');
 if(!ids.length)return null;
 if(ids.length!==1||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ids[0]))throw Error('Identifiant de rencontre invalide.');
 return ids[0].toLowerCase();
}
export function eventPage(query,index,size=20,id=eventId()){
 return id?query.eq('id',id).range(0,0):query.range(index*size,index*size+size);
}
export function eventHref(page,id){
 if(!pages.some(([p])=>p===page)||eventId('?id='+encodeURIComponent(id))!==String(id).toLowerCase())throw Error('Lien de rencontre invalide.');
 return '/admin-v12/'+page+'.html?id='+encodeURIComponent(id);
}
export function eventNav(container,row){
 const nav=document.createElement('nav');nav.setAttribute('aria-label','Fiche rencontre · sections');
 const caption=document.createElement('p');caption.textContent=row.title||'Rencontre';nav.append(caption);
 const current=location.pathname.split('/').pop()?.replace('.html','');
 for(const [page,label] of pages){
  if(page==='agenda-correction'&&row.rejected===true)continue;
  if(page==='agenda-inscriptions'&&!['Salon','Festival'].includes(row.type))continue;
  const a=document.createElement('a');a.textContent=label;a.href=eventHref(page,row.id);
  if(current===page)a.setAttribute('aria-current','page');
  nav.append(a);
 }
 const back=document.createElement('a');back.textContent='Retour à la recherche';back.href='/admin-v12/agenda-archives.html';nav.append(back);
 container.append(nav);
}
