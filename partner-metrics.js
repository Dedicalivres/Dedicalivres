/* Dédicalivres: anonymous aggregated partner measurements.
   Nothing is stored in cookies/localStorage or sent as a visitor identifier. */
(()=>{
'use strict';
const ROOTS='[data-pm-id]';
const maps={'le-chien-du-forgeron':1,'orpheus-down':2};
const classify=(url,ref)=>{
 try{const u=new URL(url),utm=(u.searchParams.get('utm_source')||'').toLowerCase();
 if(['ig','instagram'].includes(utm))return 'Instagram'; if(['fb','facebook'].includes(utm))return 'Facebook';if(utm==='google')return 'Google';
 if(!ref)return 'Source inconnue';const host=new URL(ref).hostname.toLowerCase();
 if(/(^|\.)instagram\.com$/.test(host))return 'Instagram';
 if(/(^|\.)(facebook\.com|fb\.com)$/.test(host))return 'Facebook';
 if(/(^|\.)google\.(fr|com|be|ch|lu|ca|de|it|es|co\.uk|com\.au)$/.test(host))return 'Google';
 if(/(^|\.)(dedicalivres\.fr|xn--ddicalivres-bbb\.fr)$/.test(host))return 'Dédicalivres (interne)';
 if(/(^|\.)(bing\.com|duckduckgo\.com|search\.yahoo\.com|qwant\.com)$/.test(host))return 'Autres moteurs';
 return 'Autres sites / sources';
 }catch{return 'Source inconnue';}
};
const campaignId=slug=>maps[slug]||0;
window.DediPartnerMetrics=Object.freeze({classify,campaignId});
if(!['dedicalivres.fr','www.dedicalivres.fr'].includes(location.hostname)||document.documentElement.dataset.partnerMetrics!=='on'||navigator.doNotTrack==='1'||navigator.globalPrivacyControl===true||/bot|crawler|spider|preview|facebookexternalhit|headless/i.test(navigator.userAgent))return;
let source=classify(location.href,document.referrer),route=location.hash;
const sent=new Set(),pending=new Map(),observed=new Set();
function fields(el){const id=Number(el.dataset.pmId),placement=el.dataset.pmPlacement;if(!Number.isSafeInteger(id)||id<0||!['accueil','partenaires','vitrine','widget'].includes(placement))return null;if(id===0&&placement!=='partenaires')return null;return{id,placement};}
function send(el,kind){
 const r=fields(el),c=window.DEDICALIVRES_CONFIG;if(!r||!c?.supabaseUrl||!c?.supabaseAnonKey)return;
 const key=[r.id,r.placement,kind,route].join('|');if(sent.has(key))return;sent.add(key);
 const body=JSON.stringify({p_id:r.id,p_source:source,p_placement:r.placement,p_kind:kind});
 fetch(new URL('/rest/v1/rpc/v12_partner_metric',c.supabaseUrl),{method:'POST',headers:{apikey:c.supabaseAnonKey,'Content-Type':'application/json'},body,keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{});
}
function cancel(el){const t=pending.get(el);if(t){clearTimeout(t);pending.delete(el);}}
const targets=new Map();
const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(es=>{
 for(const e of es){const el=targets.get(e.target);if(!el)continue;cancel(el);if(e.isIntersecting&&e.intersectionRatio>=.5&&document.visibilityState==='visible'){
 pending.set(el,setTimeout(()=>{pending.delete(el);if(el.isConnected&&document.visibilityState==='visible')send(el,(el.dataset.pmPlacement==='vitrine'||el.dataset.pmId==='0')?'ouverture':'impression');},1000));}}
},{threshold:[0,.5]}):null;
function unobserve(el){for(const [t,r] of targets){if(r===el){observer?.unobserve(t);targets.delete(t);}}}
function scan(){if(location.hash!==route){route=location.hash;source='Dédicalivres (interne)';for(const el of observed){cancel(el);unobserve(el);}observed.clear();}
 for(const el of observed)if(!el.isConnected){cancel(el);observer?.unobserve(el);observed.delete(el);}
 for(const el of document.querySelectorAll(ROOTS)){if(observed.has(el)||!fields(el))continue;observed.add(el);const t=(el.dataset.pmPlacement==='vitrine'||el.dataset.pmId==='0')?(el.querySelector('h1')||el):el;targets.set(t,el);observer?.observe(t);}
}
function click(e){if(!e.isTrusted||document.visibilityState!=='visible')return;if(e.type==='auxclick'&&e.button!==1)return;const a=e.target.closest?.('a[href]'),el=a?.closest(ROOTS);if(!a||!el)return;let u;try{u=new URL(a.href,location.href)}catch{return;}if(!/^https:$/.test(u.protocol)||!/(^|\.)ulule\.com$/.test(u.hostname))return;
 // A campaign CTA must match its configured target; never count other Ulule profiles.
 const url=el.dataset.pmTarget;if(!url)return;const norm=v=>{try{const p=new URL(v);return p.origin+p.pathname.replace(/--+/g,'-').replace(/\/+$/,'');}catch{return '';}};if(norm(a.href)!==norm(url))return;send(el,'clic');
}
document.addEventListener('click',click,true);document.addEventListener('auxclick',click,true);
document.addEventListener('visibilitychange',()=>{for(const el of observed){cancel(el);observer?.unobserve(el);}observed.clear();if(document.visibilityState==='visible')scan();});
window.addEventListener('hashchange',scan);
new MutationObserver(scan).observe(document.body,{childList:true,subtree:true});scan();
})();