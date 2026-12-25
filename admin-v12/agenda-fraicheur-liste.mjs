export const J8=8;
export function inWindow(row,today,days=J8){
 const t=Date.parse(today+'T00:00:00Z');if(!Number.isFinite(t))return false;
 const end=new Date(t+days*86400000).toISOString().slice(0,10);
 return row.start_date<=end&&(row.end_date||row.start_date)>=today;
}
export async function collectFreshness(fetchPage,{size=200,max=10000}={}){
 const result=[],ids=new Set();let count=null;
 for(let offset=0;offset<=max;offset+=size){
  const r=await fetchPage(offset,offset+size-1);
  if(r.error||!Array.isArray(r.data)||!Number.isSafeInteger(r.count)||r.count<0||r.count>max||r.data.length>size)throw Error('Liste incomplète ou indisponible.');
  if(count===null)count=r.count;else if(count!==r.count)throw Error('Le registre a changé pendant le chargement. Réessaie.');
  for(const x of r.data){if(!x.id||ids.has(x.id))throw Error('Doublon pendant la lecture. Réessaie.');ids.add(x.id);result.push(x);}
  if(result.length===count)return result;
  if(r.data.length<size||result.length>count)throw Error('Liste incomplète. Réessaie.');
 }
 throw Error('Limite technique atteinte.');
}
