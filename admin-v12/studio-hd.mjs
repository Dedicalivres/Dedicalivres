const profiles={feed:{size:[1080,1350],ext:'.png'},reel:{size:[1080,1920],ext:'.mp4'},story:{size:[1080,1920],ext:'.png'}};
const origins=new Set(['canva-export','native-render']);
const basename=s=>String(s??'').split(/[\\/]/).at(-1);
const sha=async file=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
// Consume the existing Python HD contract rather than recreate its media parser.
// This verification binds a report to the exact local bytes, not the provenance itself.
export async function verifyHandoff({report,files,profile,originReviewed,visualReviewed}){
 const spec=profiles[profile];
 if(!spec||report?.statut!=='GO TECHNIQUE'||!Array.isArray(report.fichiers)||!files.length||report.fichiers.length!==files.length)throw Error('Rapport HD absent, NO-GO ou lot différent.');
 if(!originReviewed||!visualReviewed)throw Error('Journal d’export et rendu à relire humainement.');
 const matching=new Map();
 for(const row of report.fichiers){const name=basename(row?.fichier);if(!name||matching.has(name)||row.go!==true||row.statut!=='GO TECHNIQUE'||row.profil!==profile||!origins.has(row.origine_declaree)||typeof row.source_declaree!=='string'||!row.source_declaree.trim()||JSON.stringify(row.attendu)!==JSON.stringify(spec.size)||JSON.stringify(row.mesure)!==JSON.stringify(spec.size)||!name.toLowerCase().endsWith(spec.ext)||!/^[a-f0-9]{64}$/.test(row.sha256)||!Number.isSafeInteger(row.octets)||row.octets<=0)throw Error('Rapport HD non conforme.');matching.set(name,row)}
 for(const file of files){const row=matching.get(file.name);if(!row||file.size!==row.octets||await sha(file)!==row.sha256)throw Error('Le fichier remis ne correspond pas au contrôle HD : '+file.name);matching.delete(file.name)}
 return files.length;
}
export function bindHdReview($){
 let revision=0;
 function invalidate(){revision++;$('hd-statut').textContent='NO-GO · contrôle local à effectuer.';$('hd-verifier').disabled=false;}
 function reset(){for(const id of ['hd-rapport','hd-fichiers'])$(id).value='';for(const id of ['hd-origine','hd-visuel'])$(id).checked=false;invalidate()}
 for(const id of ['hd-rapport','hd-fichiers','hd-profil','hd-origine','hd-visuel'])$(id).addEventListener('change',invalidate);
 $('hd-verifier').onclick=async()=>{const g=++revision;$('hd-verifier').disabled=true;$('hd-statut').textContent='Contrôle local…';try{const reportFile=$('hd-rapport').files[0];if(!reportFile)throw Error('Rapport HD manquant.');const n=await verifyHandoff({report:JSON.parse(await reportFile.text()),files:[...$('hd-fichiers').files],profile:$('hd-profil').value,originReviewed:$('hd-origine').checked,visualReviewed:$('hd-visuel').checked});if(g===revision)$('hd-statut').textContent='Contrôle local concordant · '+n+' fichier(s) · validation finale humaine avant remise.'}catch(e){if(g===revision)$('hd-statut').textContent='NO-GO · '+e.message}finally{if(g===revision)$('hd-verifier').disabled=false}};
 return {reset};
}
