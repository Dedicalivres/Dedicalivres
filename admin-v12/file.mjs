export const TAILLE=20;
export async function pageSoumissions(client, curseur=null) {
 const opts=curseur?{p_date:curseur.date_file,p_id:curseur.id}:{};
 const r=await client.rpc('v12_file_soumissions',opts);
 if(r.error || !Array.isArray(r.data) || r.data.length>TAILLE+1) throw Error('File indisponible. Aucun résultat n’est affiché.');
 const dates=r.data.map(x=>typeof x.date_file==='string'&&typeof x.revision==='string'&&typeof x.id==='string');
 if(dates.includes(false)) throw Error('Réponse de la file incomplète.');
 const rows=r.data.slice(0,TAILLE);
 const last=r.data.length>TAILLE?rows.at(-1):null;
 return {rows, suivant:last?{date_file:last.date_file,id:last.id}:null};
}
