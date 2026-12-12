create table if not exists hotte_lecteurs_2026.cron_slots (
  slot bigint primary key, received_at timestamptz not null default clock_timestamp()
);
alter table hotte_lecteurs_2026.cron_slots enable row level security;
grant insert, select on hotte_lecteurs_2026.cron_slots to service_role;
create or replace function public.hotte_lecteurs_2026_check_cron(slot_utc bigint, signature text)
returns boolean language plpgsql security invoker
set search_path=pg_catalog,hotte_lecteurs_2026
as $$
declare at_min bigint := floor(extract(epoch from clock_timestamp()) / 60)::bigint;
begin
  if slot_utc not between at_min - 1 and at_min or signature !~ '^[0-9a-f]{64}$' then return false; end if;
  if not exists (
    select 1 from vault.decrypted_secrets
    where name='hotte_lecteurs_2026_worker'
      and encode(extensions.hmac(slot_utc::text,decrypted_secret,'sha256'),'hex')=signature
  ) then return false; end if;
  insert into cron_slots(slot) values (slot_utc) on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.hotte_lecteurs_2026_check_cron(bigint,text) from public,anon,authenticated;
grant execute on function public.hotte_lecteurs_2026_check_cron(bigint,text) to service_role;
