'use strict';
(() => {
 const links=Object.freeze({
  'le-chien-du-forgeron':'/partenaires/le-chien-du-forgeron/',
  'orpheus-down-broche-jaspage':'/partenaires/orpheus-down/',
 });
 window.DEDICALIVRES_VITRINES=Object.freeze({get(value){
  try{const u=new URL(value);if(u.origin!=='https://fr.ulule.com')return '';
   const slug=u.pathname.replace(/^\/+|\/+$/g,'').replace(/--+/g,'-');
   return Object.hasOwn(links,slug)?links[slug]:'';
  }catch{return '';}
 }});
})();
