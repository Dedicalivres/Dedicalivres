const result = (status, count = null) => ({ status, count });

function sessionValide(session, now) {
  return typeof session?.user?.id === 'string' &&
    typeof session.access_token === 'string' &&
    Number.isFinite(session.expires_at) && session.expires_at * 1000 > now();
}

/** Réutilise seulement le client V11 et ne renvoie ni identité ni jeton. */
export async function controlerEntree(client, now = Date.now) {
  if (!client?.auth || typeof client.from !== 'function') return result('indisponible');
  try {
    const first = await client.auth.getSession();
    if (first.error) return result('indisponible');
    const session = first.data?.session;
    if (!sessionValide(session, now)) return result('connexion');
    const user = await client.auth.getUser();
    if (user.error) return result([401,403].includes(user.error.status) ? 'connexion' : 'indisponible');
    if (user.data?.user?.id !== session.user.id) return result('connexion');
    const roles = await client.from('admin_users').select('user_id').eq('user_id', session.user.id).limit(1);
    if (roles.error) return result('indisponible');
    if (!roles.data?.some(row => row.user_id === session.user.id)) return result('refusee');
    if (!sessionValide(session, now)) return result('connexion');
    const r = await client.from('events').select('id', {count:'exact',head:true}).eq('validated',false).eq('rejected',false);
    if (r.error || !Number.isSafeInteger(r.count) || r.count < 0) return result('indisponible');
    const latest = await client.auth.getSession();
    if (latest.error) return result('indisponible');
    const active = latest.data?.session;
    if (!sessionValide(active, now) || active.user.id !== session.user.id || active.access_token !== session.access_token) return result('connexion');
    return result('lecture', r.count);
  } catch { return result('indisponible'); }
}
