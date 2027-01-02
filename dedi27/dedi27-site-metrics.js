/* DEDI27 · mesure minimale des ouvertures SPA, hors production tant que gate=off.
   Aucun identifiant de visiteur, aucun cookie, aucun stockage persistant ; pas de
   chemin de fiche, mot de recherche, URL référente ni User-Agent brut envoyé. */
(function(root){
"use strict";
const ORIGIN='https://dedicalivres.fr',BASE='https://pwyetrqyiaxpzjrafpvb.supabase.co';
const ROUTES={agenda:'Agenda',fiche:'Fiche événement',candidatures:'Agenda candidatures',archives:'Agenda archives','autrices-auteurs':'Auteurs','autrice-auteur':'Auteurs',partenaires:'Partenaires',vitrine:'Partenaires',association:'Association',contribuer:'Contribution',reperes:'Repères','livre-or':'Livre d’or'};
const UTM={instagram:'instagram',ig:'instagram',facebook:'facebook',fb:'facebook',google:'google',radar:'radar',radar_push:'radar_push',radar_app:'radar_app',radar_web:'radar_web'};
const agents=[['meta-webindexer','social','Meta'],['meta-externalagent','social','Meta'],['facebookexternalhit','social','Meta'],['googlebot','search','Google'],['adsbot-google','search','Google'],['bingbot','search','Bing'],['bingpreview','search','Bing'],['duckduckbot','search','DuckDuckGo'],['yandexbot','search','Yandex'],['baiduspider','search','Baidu'],['petalbot','search','Petal'],['applebot','search','Apple'],['qwantbot','search','Qwant'],['gptbot','ai','OpenAI'],['oai-searchbot','ai','OpenAI'],['chatgpt-user','ai','OpenAI'],['claudebot','ai','Anthropic'],['claude-searchbot','ai','Anthropic'],['claude-user','ai','Anthropic'],['perplexitybot','ai','Perplexity'],['bytespider','ai','ByteDance'],['amazonbot','ai','Amazon'],['ahrefsbot','seo','Ahrefs'],['semrushbot','seo','Semrush'],['mj12bot','seo','Majestic'],['dotbot','seo','DotBot'],['certsignalbot','seo','CertSignal'],['hubspot crawler','seo','HubSpot'],['linkedinbot','social','LinkedIn'],['twitterbot','social','Twitter'],['crawler','other','Other'],['spider','other','Other'],['bot','other','Other']];
function crawler(ua){return agents.find(x=>String(ua||'').toLowerCase().includes(x[0]))||null}
function safeRef(value){if(!value)return null;let u;try{u=new URL(value)}catch{return null}if(!['http:','https:'].includes(u.protocol))return null;const h=u.hostname.toLowerCase(),is=d=>h===d||h.endsWith('.'+d);
 if(is('instagram.com'))return 'https://instagram.com/';if(is('facebook.com')||is('fb.com'))return 'https://facebook.com/';if(/^([a-z0-9-]+\.)*google\.(fr|com|be|ch|lu|ca|de|it|es|co\.uk|com\.au)$/.test(h))return 'https://google.fr/';if(is('dedicalivres.fr')||is('xn--ddicalivres-bbb.fr'))return ORIGIN+'/';const otherSearch=['bing.com','duckduckgo.com','search.yahoo.com','qwant.com'].find(is);if(otherSearch)return 'https://'+otherSearch+'/';
 return 'source-externe-non-classee'; // libellé générique, pas d'origine réelle stockée
}
function payload({route,initial,pathname,search,referrer,ua,hasHash}){
 if(!Object.hasOwn(ROUTES,route)||!['/','/index.html','/dedi27/accueil.html'].includes(pathname))return null;
 const value=String(new URLSearchParams(search||'').get('utm_source')||'').trim().toLowerCase();const utm=initial&&Object.hasOwn(UTM,value)?UTM[value]:null;
 const path=pathname+(utm?'?utm_source='+utm:'')+(route==='agenda'&&!hasHash?'':'#'+route);
 const page=initial&&route==='agenda'&&!hasHash?'Accueil':ROUTES[route];
 const p={page,path,referrer:initial?safeRef(referrer):ORIGIN+'/'},b=crawler(ua);
 return b?{table:'crawler_visits',row:{...p,visit_kind:'site',event_id:null,user_agent:'bot:'+b[0],crawler_agent:b[0],crawler_category:b[1],crawler_family:b[2]}}:{table:'site_visits',row:{...p,user_agent:null}};
}
const api={payload,safeRef,crawler};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
if(root.document?.documentElement?.dataset.dedi27Traffic!=='on'||root.location?.origin!==ORIGIN)return;
const consent=()=>root.navigator.globalPrivacyControl!==true&&root.navigator.doNotTrack!=='1'&&root.doNotTrack!=='1';
let initial=true,last=null;const seen=new Set();
document.addEventListener('dedi27:route-view',e=>{if(!consent())return;const route=e.detail?.route,hash=location.hash;const k=route+'|'+hash;if(k===last||seen.has(k)||seen.size>=150)return;
 const data=payload({route,initial,pathname:location.pathname,search:location.search,referrer:document.referrer,ua:navigator.userAgent,hasHash:Boolean(hash)});if(!data)return;
 const conf=root.DEDICALIVRES_CONFIG;if(conf?.supabaseUrl!==BASE||!conf.supabaseAnonKey?.startsWith('sb_publishable_'))return;
 last=k;seen.add(k);initial=false;
 void fetch(BASE+'/rest/v1/'+data.table,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',headers:{apikey:conf.supabaseAnonKey,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify(data.row),keepalive:true}).catch(()=>{});
});
})(typeof window!=='undefined'?window:globalThis);
