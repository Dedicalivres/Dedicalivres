import { readFile, mkdir, writeFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SITE="https://dedicalivres.fr";
const DIR="partenaires", MARK="dd-partner-seo-managed-v1";
const SOURCE="https://pwyetrqyiaxpzjrafpvb.supabase.co";
const URL_RE=/^https:\/\/(?:(?:fr|www|en|es|de|it)\.)?ulule\.com\/([a-z0-9_-]{1,120})\/?$/i;
const IMG_RE=/^https:\/\/(?:dedicalivres\.fr|pub-45a59368068e48578d3b1a1bb519c543\.r2\.dev)\/[a-zA-Z0-9_./%-]+$/;
const keys="id,revision,title,author,description,kind,campaign_url,image_url,enabled,voluntary,starts_on,ends_on";
const parisDate = now => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(now);
const esc = v => String(v).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
const idOk = n => Number.isSafeInteger(n)&&n>0&&String(n).length<=15;
const dateOk = d => typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d);
const safeImage = s => typeof s==="string"&&(s===""||(IMG_RE.test(s)&&!s.includes("..")&&!/%(?:2e|2f|5c)/i.test(s)));
function valid(row) {
 return row?.kind==="ulule"&&idOk(row.id)&&idOk(row.revision)&&typeof row.campaign_url==="string"&&URL_RE.test(row.campaign_url)&&
 safeImage(row.image_url)&&typeof row.enabled==="boolean"&&typeof row.voluntary==="boolean"&&dateOk(row.starts_on)&&dateOk(row.ends_on)&&row.starts_on<=row.ends_on&&
 ["title","author","description"].every((k,i)=>typeof row[k]==="string"&&row[k].trim()&&row[k].length<=[100,100,450][i]);
}
const location = id => SITE+"/partenaires/campagne-"+id+"/";
// The two existing, human-maintained vitrines are discoverable only while their
// matching approved campaign is active. Generic managed pages remain intact.
const vitrineLocations = Object.freeze({
 "1:le-chien-du-forgeron": "/partenaires/le-chien-du-forgeron/",
 "2:orpheus-down-broche-jaspage": "/partenaires/orpheus-down/",
});
const vitrineLocation = r => vitrineLocations[r.id+":"+URL_RE.exec(r.campaign_url)[1].toLowerCase().replace(/-+/g,"-")] ?? null;

const metaDescription=r=>{
 const clean=r.description.replace(/\s+/gu," ").trim();
 if(clean.length<=160)return clean;
 const words=clean.slice(0,156).replace(/\s+\S*$/u,"");
 return (words||clean.slice(0,156))+"…";
};
export function trackedCampaignUrl(r,medium="widget"){
 const raw=r?.campaign_url;if(r?.kind!=="ulule"||!['widget','page-campagne'].includes(medium)||typeof raw!=="string")return raw;
 const hit=raw.match(/^https:\/\/fr\.ulule\.com\/([a-z0-9_-]+)\/?$/i);if(!hit)return raw;
 const slug=hit[1].toLowerCase().replace(/-+/g,"-");
 const campaign={"1:le-chien-du-forgeron":241123,"2:orpheus-down-broche-jaspage":240849}[r.id+":"+slug];
 if(!campaign)return raw;
 const u=new URL(raw);u.pathname="/"+slug+"/";u.searchParams.set("ul_campaign","presale_"+campaign);u.searchParams.set("ul_source","dedicalivres");u.searchParams.set("ul_medium",medium);return u.href;
 }
function page(r){
 const canonical=location(r.id);
 const tracked=trackedCampaignUrl(r,"page-campagne"),measured=tracked!==r.campaign_url;
 const title=esc(r.title+" · "+r.author+" | Dédicalivres");
 const desc=esc(metaDescription(r));const image=r.image_url?esc(r.image_url):SITE+"/assets/brand/table-rencontres-720.jpg";
 return `<!doctype html>
<!-- ${MARK} -->
<html lang="fr"${measured?' data-partner-metrics="on"':''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}"><meta name="robots" content="index,follow">
<link rel="canonical" href="${canonical}"><meta property="og:url" content="${canonical}"><meta property="og:type" content="website"><meta property="og:locale" content="fr_FR">
<meta property="og:site_name" content="Dédicalivres"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico?v=table-02" sizes="any"><link rel="icon" type="image/svg+xml" href="/assets/brand/favicon-table-rencontres.svg"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=table-02">
<link rel="stylesheet" href="/style.css?v=site-ux-01"><link rel="stylesheet" href="/partner-widgets.css?v=partners-ulule-01">
<script src="/partenaires/campagnes-config.js" defer></script><script src="/partner-widgets.js?v=partners-ulule-01" defer></script><script src="/partenaires/campagne.js?v=1" defer></script>${measured?'<script src="/partner-metrics.js" defer></script>':''}</head>
<body><main class="dpw-campaign-page"><nav aria-label="Retour"><a href="/partenaires/">Retour aux projets partenaires</a></nav>
<p data-dpw-status role="status">Vérification de la disponibilité de la campagne…</p>
<article data-dpw-campaign="${r.id}" data-revision="${r.revision}" hidden${measured?` data-pm-id="${r.id}" data-pm-placement="vitrine" data-pm-target="${esc(r.campaign_url)}"`:''}>
<p class="dpw-kicker">FINANCEMENT PARTICIPATIF · ULULE</p><h1>${esc(r.title)}</h1><p class="dpw-author">${esc(r.author)}</p>
${r.image_url?`<img class="dpw-image" src="${image}" alt="" decoding="async" referrerpolicy="no-referrer">`:""}
<div data-gauge-target></div><p class="dpw-description">${esc(r.description)}</p><p class="dpw-disclosure">Soutien associatif bénévole, non rémunéré. Les contributions se font uniquement sur Ulule.</p>
<a class="dpw-link" href="${esc(tracked)}" rel="noopener noreferrer" referrerpolicy="no-referrer">Voir la campagne sur Ulule</a>
</article><noscript>Activez JavaScript pour vérifier si cette campagne est toujours affichée.</noscript>
</main></body></html>
`;
}
export function generate(rows,now=new Date()){
 if(!Array.isArray(rows)||rows.length>20||!rows.every(valid)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Registre incohérent ou au-delà de 20 campagnes ; aucun changement.");
 const active=rows.filter(r=>r.enabled&&r.voluntary&&r.starts_on<=parisDate(now)&&r.ends_on>=parisDate(now)).sort((a,b)=>a.id-b.id);
 const slugs=active.map(r=>URL_RE.exec(r.campaign_url)[1].toLowerCase().replace(/-+/g,"-"));
 if(new Set(slugs).size!==slugs.length)throw Error("Campagne Ulule publiée en doublon ; aucun changement.");
 const revisionIndex=Object.fromEntries(active.map(r=>[r.id,r.revision]));
 const out=new Map(active.map(r=>[`${DIR}/campagne-${r.id}/index.html`,page(r)]));
 out.set(DIR+"/campagnes-index.json",JSON.stringify(revisionIndex,null,2)+"\n");
 out.set("sitemap-partenaires.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[SITE+"/partenaires/",...active.map(r=>location(r.id)),...active.map(vitrineLocation).filter(Boolean).map(p=>SITE+p)].map(u=>"  <url><loc>"+u+"</loc></url>").join("\n")+"\n</urlset>\n");
 return out;
}
export async function anonymousConfig(root) {
 const text=await readFile(path.join(root,"config.js"),"utf8");
 const context=vm.createContext({window:{}});vm.runInContext(text,context,{timeout:1000});
 const cfg=context.window.DEDICALIVRES_CONFIG;
 if(cfg.supabaseUrl!==SOURCE||typeof cfg.supabaseAnonKey!=="string"||!cfg.supabaseAnonKey)throw Error("Configuration publique inattendue.");
 if(!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(cfg.supabaseAnonKey)){
  const payload=JSON.parse(Buffer.from(cfg.supabaseAnonKey.split(".")[1]??"","base64url").toString("utf8"));
  if(payload.role!=="anon"||payload.ref!=="pwyetrqyiaxpzjrafpvb")throw Error("Seule la clé publique anonyme de ce projet est autorisée.");
 }
 return {supabaseUrl:cfg.supabaseUrl,supabaseAnonKey:cfg.supabaseAnonKey};
}
export async function anonymousRows(root, network=fetch) {
 const cfg=await anonymousConfig(root);
 const u=new URL("/rest/v1/partner_widgets",SOURCE);
 u.search=new URLSearchParams({select:keys,kind:"eq.ulule",order:"id.asc",limit:"21",enabled:"eq.true",voluntary:"eq.true"}).toString();
 const r=await network(u,{headers:{apikey:cfg.supabaseAnonKey,Prefer:"count=exact"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("Registre public inaccessible ; aucun changement.");
 const rows=await r.json();
 if(!Array.isArray(rows)||r.headers.get("content-range")?.split("/").pop()!==String(rows.length))throw Error("Registre public incomplet ; aucun changement.");
 return rows;
}
async function projection(root){
 const out=generate(await anonymousRows(root));
 // Do not change robots exclusion of the site's shared config. Crawlers only need these two public fields.
 const cfg=await anonymousConfig(root);
 out.set("partenaires/campagnes-config.js","window.DEDICALIVRES_CONFIG = Object.freeze("+JSON.stringify(cfg)+");\n");
 return out;
}
async function managedPaths(root, out){
 const old=[];
 for(const d of await readdir(path.join(root,DIR),{withFileTypes:true})){
  if(!d.isDirectory()||!/^campagne-\d{1,15}$/.test(d.name))continue;
  const rel=DIR+"/"+d.name+"/index.html";
  const contents=await readFile(path.join(root,rel),"utf8");
  if(!contents.includes("<!-- "+MARK+" -->"))throw Error("Fichier non géré : "+rel);
  const files=await readdir(path.join(root,DIR,d.name));
  if(files.length!==1||files[0]!=="index.html")throw Error("Dossier mixte : "+d.name);
  old.push(rel);
 }
 return old;
}
export async function reconcile(root,out,check=false,confirm=async()=>{}){
 const old=await managedPaths(root,out);
 const remove=old.filter(f=>!out.has(f));const set=[];
 for(const [rel,newText] of out){
  let current;try{current=await readFile(path.join(root,rel),"utf8")}catch(e){if(e.code!=="ENOENT")throw e}
  if(current!==newText)set.push([rel,newText]);
 }
 if(check)return !set.length&&!remove.length;
 await confirm();
 for(const [rel,contents] of set){await mkdir(path.dirname(path.join(root,rel)),{recursive:true});await writeFile(path.join(root,rel),contents)}
 for(const rel of remove){await rm(path.join(root,rel));await rm(path.dirname(path.join(root,rel)),{recursive:true})}
 return {changed:set.length,removed:remove.length};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=path.resolve(new URL("../",import.meta.url).pathname);
 try{
  const first=await projection(root);
  const result=await reconcile(root,first,process.argv.includes("--verify-live"),async()=>{
   const fresh=await projection(root);
   if(JSON.stringify([...first])!==JSON.stringify([...fresh]))throw Error("Le registre public a changé entre les deux lectures.");
  });
  if(result===false)throw Error("La projection ne correspond plus au registre public.");
  console.log(result===true?"Projection conforme.":`Projection : ${result.changed} fichier(s) actualisé(s), ${result.removed} retiré(s).`);
 }catch(e){console.error(e.message);process.exitCode=1}
}
