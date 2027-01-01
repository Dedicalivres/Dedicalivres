/* Mise en forme des pages territoriales de la recette. Aucun appel réseau ni changement des sources. */
(() => {
 'use strict';
 const labels=new Map([['dédicace','Dedicaces'],['salon','Salons-Festivals'],['festival','Salons-Festivals'],['rencontre','Autres'],['autre','Autres']]);
 const prefix='/dedi27/visuels/';
 function decorate(){
 for(const row of document.querySelectorAll('#a-venir li[data-event-id],li[data-featured-event-id]')){
  if(row.dataset.status==='past')continue;
  const key=[...row.querySelectorAll('p')].map(p=>p.textContent.split(' · ').at(-1)?.trim().toLowerCase()).find(v=>labels.has(v));
  if(!key||row.querySelector('img'))continue;
  const img=new Image(48,64);img.src=prefix+'DEDI27-'+labels.get(key)+'-aquarelle-titree.webp';
  img.alt='';img.loading='lazy';img.decoding='async';row.classList.add('territory-illustree');row.prepend(img);
 }
 for(const a of document.querySelectorAll('[data-event-id="4c291070-eb2e-418d-8ed0-24b9f3bfb11b"] h3 a,[data-featured-event-id="4c291070-eb2e-418d-8ed0-24b9f3bfb11b"] h3 a'))
  if(a.textContent==='Salon "Le Plumes du Ponant"')a.textContent='Salon « Les Plumes du Ponant »';
 }
 decorate();
 document.addEventListener('dedi27:territoire-actualise',decorate);
})();
