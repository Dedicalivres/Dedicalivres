const e=code=>new Error(code);
function active(session,id,now){
 return typeof session?.user?.id==='string' && (!id||session.user.id===id) &&
        typeof session.access_token==='string' && Number.isFinite(session.expires_at) && session.expires_at*1000>now();
}
async function sessionDe(client,id,now){
 if(!client?.auth||typeof client.rpc!=='function')throw e('indisponible');
 const r=await client.auth.getSession();
 if(r.error||!active(r.data?.session,id,now))throw e('expire');
 return r.data.session;
}
export async function ouvrirVeille(client,now=Date.now){
 const session=await sessionDe(client,null,now);
 const user=await client.auth.getUser();
 if(user.error||user.data?.user?.id!==session.user.id)throw e('expire');
 const roles=await client.from('admin_users').select('user_id').eq('user_id',session.user.id).limit(1);
 if(roles.error)throw e('indisponible');
 if(!roles.data?.some(row=>row.user_id===session.user.id))throw e('interdit');
 const verified=await sessionDe(client,session.user.id,now);
 return {id:verified.user.id,expiresAt:verified.expires_at*1000};
}
const ops=new Set(['file','import','corriger','relire','transferer']);
export async function appelerVeille(client,id,op,p,now=Date.now){
 if(!id||!ops.has(op))throw e('interdit');
 const session=await sessionDe(client,id,now);
 const prive=op==='relire'||op==='transferer';
 const r=await client.rpc(prive?'v12_veille_privee':'v12_veille_registre',prive?{p_action:op,...p}:{op,p});
 await sessionDe(client,session.user.id,now);
 if(!r.error)return r.data;
 const code=r.error.code;
 if(code==='PGRST202'||code==='42883')throw e('ferme');
 if(code==='42501')throw e('interdit');
 if(code==='PGRST303'||r.status===401)throw e('expire');
 if(code==='40001'||code==='PT409')throw e('conflit');
 throw e('Opération non confirmée. Actualisez avant de réessayer.');
}
