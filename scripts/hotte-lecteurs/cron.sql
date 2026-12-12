-- Installation limitée au projet de production Hotte.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table if not exists hotte_lecteurs_2026.cron_http (
  slot bigint primary key, request_id bigint not null, dispatched_at timestamptz not null default clock_timestamp()
);
alter table hotte_lecteurs_2026.cron_http enable row level security;

select vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),
  'hotte_lecteurs_2026_worker', 'Signature à durée courte du worker Hotte lecteurs')
where not exists(select 1 from vault.secrets where name='hotte_lecteurs_2026_worker');

select cron.schedule('hotte-lecteurs-2026', '* * * * *', $run$
  with slot as (select floor(extract(epoch from clock_timestamp()) / 60)::bigint n)
  insert into hotte_lecteurs_2026.cron_http(slot,request_id)
  select n, net.http_post(
    url := 'https://pwyetrqyiaxpzjrafpvb.supabase.co/functions/v1/hotte-lecteurs/worker',
    headers := jsonb_build_object('Content-Type','application/json','x-hotte-slot',n::text,
                                  'x-hotte-signature', encode(extensions.hmac(n::text,decrypted_secret,'sha256'),'hex')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  )
  from slot cross join vault.decrypted_secrets
  where name='hotte_lecteurs_2026_worker'
    and exists(select 1 from hotte_lecteurs_2026.control where id and purged_at is null)
  on conflict (slot) do nothing;
$run$);
