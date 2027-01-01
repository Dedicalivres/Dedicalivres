'use strict';
/* Enrolment is never initiated without an explicit user gesture. Push sending remains disabled in recipe. */
(() => {
const TOKEN_KEY='radar-push-enrollment-v1';
const $=id=>document.getElementById(id);
let config=null,apiBase=null,registered=false,working=false;
function read(){try{const v=JSON.parse(localStorage.getItem(TOKEN_KEY)||'null');return v&&typeof v.installationId==='string'&&typeof v.installationToken==='string'?v:null;}catch{return null;}}
function write(v){if(v)localStorage.setItem(TOKEN_KEY,JSON.stringify(v));else localStorage.removeItem(TOKEN_KEY);}
const status=t=>{$('activation-alert-state').textContent=t;$('push-status').textContent=t;};
function buttons(){const on=registered;$('activation-alert').textContent=on?'Alertes inscrites':'Activer les alertes';$('activation-alert').disabled=working||on;$('push-disable').hidden=!read()&&!registered;$('push-disable').disabled=working;$('push-enable').disabled=working||on;$('push-enable').textContent=on?'Inscription active':'Autoriser les notifications';}
function fromBase64(s){const str=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(str,x=>x.charCodeAt(0));}
function tok(v){return v?{Authorization:'Bearer '+v.installationToken}:{};}
async function req(path,body,existing){if(!apiBase)throw Error('Service d’alertes non configuré');const res=await fetch(new URL(path,apiBase),{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json',...tok(existing)}:{},body:body?JSON.stringify(body):undefined,cache:'no-store',mode:'cors',credentials:'omit',redirect:'error'});let d;try{d=await res.json();}catch{throw Error('Réponse serveur illisible');}if(!res.ok||d.ok===false)throw Error(d.message||d.error||'Service indisponible');return d;}
async function loadConfig(){try{const manifest=await fetch('./config-public.json',{cache:'no-store',credentials:'same-origin',redirect:'error'}).then(r=>{if(!r.ok)throw Error('Configuration indisponible');return r.json();});if(manifest.schema!=='radar.config/1'||typeof manifest.apiBase!=='string')throw Error('Service non ouvert');const u=new URL(manifest.apiBase,location.origin);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/radar/api/')throw Error('Origine non conforme');apiBase=u.href;const c=await req('config');if(c.mode!=='production'||typeof c.vapidPublicKey!=='string')throw Error('Environnement non reconnu');config=c;return c;}catch{config=null;apiBase=null;return null;}}
const supported=()=>isSecureContext&&'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
async function start(){
 if(working||registered)return;
 const pref=window.RadarPreference?.getEnrollment();
 if(!pref){status('Choisis et confirme d’abord une commune ou un territoire.');window.RadarPreference?.openSettings();return;}
 if(!supported()){status('Notifications non prises en charge ici. Sur iPhone, ouvre le Radar installé à l’écran d’accueil.');return;}
 if(!config?.enrollmentEnabled){status('Les alertes ne sont pas encore ouvertes. Le Radar et son agenda restent utilisables.');return;}
 if(Notification.permission==='denied'){status('Notifications refusées : tu peux changer ce réglage dans les paramètres du navigateur ou de l’app.');return;}
 working=true;buttons();let newlyCreated=null;
 try{
  // Preserve direct user activation for Safari and Chromium; no network before requesting permission.
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(permission!=='granted'){status('Permission non accordée. Le Radar reste accessible sans notifications.');return;}
  const reg=await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  if(!sub){sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:fromBase64(config.vapidPublicKey)});newlyCreated=sub;}
  let old=read();const installationId=old?.installationId||crypto.randomUUID();
  const result=await req('subscriptions',{installationId,subscription:sub.toJSON(),preference:pref,consent:true,testConsent:false},old);
  if(!result.registered||!(result.installationToken||old?.installationToken))throw Error('Inscription non confirmée');
  write({installationId,installationToken:result.installationToken||old.installationToken});registered=true;newlyCreated=null;status(config.enabled?'Notifications autorisées, inscription enregistrée.':'Inscription enregistrée ; alertes suspendues pour le moment.');
 }catch(e){if(newlyCreated)try{await newlyCreated.unsubscribe();}catch{};status('Inscription non confirmée : '+(e.message||'erreur du navigateur')+'. Tu peux réessayer.');}
 finally{working=false;buttons();}
}
async function disable(){
 if(working)return;working=true;buttons();let remoteOk=true,localOk=true;const x=read();
 try{if(x)await req('unsubscribe',{installationId:x.installationId},x);}catch{remoteOk=false;}
 try{if('serviceWorker'in navigator){const r=await navigator.serviceWorker.getRegistration('./');const s=await r?.pushManager.getSubscription();if(s)await s.unsubscribe();}}catch{localOk=false;}
 if(remoteOk&&localOk){write(null);registered=false;status('Désinscription confirmée. Aucune nouvelle notification.');}else{registered=false;status('Désinscription partielle : '+(remoteOk?'serveur confirmé':'serveur à recontacter')+' ; '+(localOk?'abonnement navigateur supprimé':'abonnement navigateur à vérifier')+'. Réessaie la désinscription.');}
 working=false;buttons();
}
async function updatePreference(){
 if(!registered||working)return;const x=read(),pref=window.RadarPreference?.getEnrollment();if(!pref||!x)return;
 try{const r=await navigator.serviceWorker.getRegistration('./');const sub=await r?.pushManager.getSubscription();if(!sub)throw Error('abonnement expiré');await req('subscriptions',{installationId:x.installationId,subscription:sub.toJSON(),preference:pref,consent:true,testConsent:false},x);status('Périmètre des alertes mis à jour.');}catch{registered=false;status('Le nouveau périmètre n’a pas été confirmé. Désabonne-toi ou réessaie avant de recevoir de nouvelles alertes.');buttons();}
}
async function init(){
 await loadConfig();let x=read();if(x&&supported()&&Notification.permission==='granted'){try{const r=await navigator.serviceWorker.getRegistration('./');const sub=await r?.pushManager.getSubscription();const remote=sub?await req('status',{installationId:x.installationId},x):null;registered=!!sub&&remote?.registered===true;status(registered?'Abonnement navigateur et serveur confirmés.':'Abonnement non confirmé : réactive les alertes.');}catch{registered=false;}}else if(config?.enrollmentEnabled){status('Prêt à demander la permission après choix du périmètre.');}else{status('Service d’alertes indisponible. Aucune permission n’est demandée.');}buttons();
}
$('activation-alert').addEventListener('click',start);$('push-enable').addEventListener('click',start);$('push-disable').addEventListener('click',disable);
window.addEventListener('radar:preference-confirmed',updatePreference);
window.RadarPush={refreshConfig:loadConfig};
init();
})();
