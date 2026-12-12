begin;
create schema hotte_lecteurs_2026;
revoke all on schema hotte_lecteurs_2026 from public, anon, authenticated;
grant usage on schema hotte_lecteurs_2026 to service_role;

create table hotte_lecteurs_2026.control (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  opens_at timestamptz not null default '2026-12-12 08:00 Europe/Paris',
  closes_at timestamptz not null default '2026-12-24 20:00 Europe/Paris',
  check (opens_at < closes_at),
  last_notice_at timestamptz,
  fulfillment_ended_at timestamptz,
  purged_at timestamptz,
  aggregate_confirmed integer
);
insert into hotte_lecteurs_2026.control default values;

create table hotte_lecteurs_2026.readers (
  email_hash text primary key,
  email_box text not null,
  terms text not null,
  code_hash text unique,
  code_expires_at timestamptz not null,
  confirmed_at timestamptz,
  number text unique,
  check ((confirmed_at is null) = (number is null))
);
create table hotte_lecteurs_2026.outbox (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null references hotte_lecteurs_2026.readers on delete cascade,
  kind text not null check (kind in ('code', 'number')),
  sealed_code text,
  created_at timestamptz not null,
  expires_at timestamptz,
  claimed_at timestamptz,
  state text not null default 'queued' check (state in ('queued', 'sending', 'accepted', 'review', 'expired')),
  provider_id text
);
create index hotte_2026_outbox_queue on hotte_lecteurs_2026.outbox (state, created_at);
create index hotte_2026_code_rate on hotte_lecteurs_2026.outbox (created_at) where kind = 'code';
create index hotte_2026_outbox_address on hotte_lecteurs_2026.outbox (email_hash, kind);
create unique index hotte_2026_one_number_mail on hotte_lecteurs_2026.outbox (email_hash) where kind = 'number';
alter table hotte_lecteurs_2026.control enable row level security;
alter table hotte_lecteurs_2026.readers enable row level security;
alter table hotte_lecteurs_2026.outbox enable row level security;
grant select, insert, update, delete on all tables in schema hotte_lecteurs_2026 to service_role;

create function public.hotte_lecteurs_2026_rpc(action text, data jsonb)
returns jsonb language plpgsql security invoker
set search_path = pg_catalog, hotte_lecteurs_2026
as $$
declare
  settings hotte_lecteurs_2026.control%rowtype;
  reader hotte_lecteurs_2026.readers%rowtype;
  mail hotte_lecteurs_2026.outbox%rowtype;
  now_at timestamptz;
  is_open boolean;
  expiry timestamptz;
  ticket text;
  pending boolean;
begin
  if action in ('register', 'confirm', 'claim', 'maintain') then
    select * into strict settings from control where id for update;
  else
    select * into strict settings from control where id;
  end if;
  -- Évaluer l'heure après acquisition du verrou, y compris si une requête a attendu.
  now_at := clock_timestamp();
  is_open := settings.enabled and now_at >= settings.opens_at and now_at < settings.closes_at;

  case action
  when 'state' then
    return jsonb_build_object('open', is_open, 'closed', now_at >= settings.closes_at);
  when 'register' then
    if not is_open then return '"closed"'; end if;
    if data->>'terms' is distinct from 'hotte-lecteurs-2026-v2' then return '"invalid"'; end if;
    select * into reader from readers where email_hash = data->>'email_hash';
    if found and (reader.confirmed_at is not null or reader.code_expires_at > now_at) then
      return '"accepted"';
    end if;
    if exists (select 1 from outbox where email_hash = data->>'email_hash' and kind = 'code'
               and state in ('sending', 'review')) then
      return '"accepted"';
    end if;
    if (select count(*) from outbox where email_hash = data->>'email_hash' and kind = 'code') >= 3 then
      return '"accepted"';
    end if;
    if (select count(*) from outbox where kind = 'code' and created_at > now_at - interval '1 minute') >= 30 then
      return '"limited"';
    end if;
    expiry := least(settings.closes_at, now_at + interval '24 hours');
    insert into readers(email_hash, email_box, terms, code_hash, code_expires_at)
      values (data->>'email_hash', data->>'email_box', data->>'terms', data->>'code_hash', expiry)
      on conflict (email_hash) do update set
        terms = excluded.terms, code_hash = excluded.code_hash, code_expires_at = excluded.code_expires_at;
    insert into outbox(email_hash, kind, sealed_code, created_at, expires_at)
      values (data->>'email_hash', 'code', data->>'code_box', now_at, expiry);
    return '"accepted"';
  when 'confirm' then
    if not is_open then return '"closed"'; end if;
    select * into reader from readers
      where code_hash = data->>'code_hash' and code_expires_at > now_at and confirmed_at is null;
    if not found then return '"invalid"'; end if;
    loop
      ticket := (10000000 + (('x' || substr(gen_random_uuid()::text,1,8))::bit(32)::bigint % 90000000))::text;
      exit when not exists (select 1 from readers where number = ticket);
    end loop;
    update readers set confirmed_at = now_at, number = ticket, code_hash = null
      where email_hash = reader.email_hash;
    insert into outbox(email_hash, kind, created_at) values (reader.email_hash, 'number', now_at);
    return '"accepted"';
  when 'pending' then
    select settings.enabled and exists(select 1 from outbox where state = 'queued'
      and (expires_at is null or expires_at > now_at)) into pending;
    return to_jsonb(pending);
  when 'claim' then
    if not settings.enabled then return 'null'; end if;
    select * into mail from outbox where state = 'queued'
      and (expires_at is null or expires_at > now_at)
      order by created_at, id limit 1 for update skip locked;
    if not found then return 'null'; end if;
    update outbox set state = 'sending', claimed_at = now_at where id = mail.id;
    select * into strict reader from readers where email_hash = mail.email_hash;
    return jsonb_build_object('id', mail.id, 'kind', mail.kind, 'email_box', reader.email_box,
      'code_box', mail.sealed_code, 'number', reader.number);
  when 'settle' then
    update outbox set state = case when data->>'provider_id' is null then 'review' else 'accepted' end,
      provider_id = data->>'provider_id', sealed_code = null
      where id = (data->>'id')::uuid and state = 'sending';
    return '"ok"';
  when 'maintain' then
    update outbox set state = 'expired', sealed_code = null
      where state = 'queued' and expires_at <= now_at;
    update outbox set state = 'review', sealed_code = null
      where state = 'sending' and claimed_at <= now_at - interval '2 minutes';
    update readers set code_hash = null where code_hash is not null and code_expires_at <= now_at;
    if settings.purged_at is null and settings.last_notice_at >= settings.closes_at
      and settings.fulfillment_ended_at >=
        (((settings.last_notice_at at time zone 'Europe/Paris') + interval '14 days') at time zone 'Europe/Paris')
      and now_at >=
        (((settings.fulfillment_ended_at at time zone 'Europe/Paris') + interval '30 days') at time zone 'Europe/Paris') then
      update control set purged_at = now_at, enabled = false,
        aggregate_confirmed = (select count(*) from readers
          where terms in ('hotte-lecteurs-2026-v1','hotte-lecteurs-2026-v2') and confirmed_at is not null) where id;
      delete from readers where terms in ('hotte-lecteurs-2026-v1','hotte-lecteurs-2026-v2');
    end if;
    return '"ok"';
  else
    raise exception 'Action non reconnue';
  end case;
end;
$$;
revoke all on function public.hotte_lecteurs_2026_rpc(text, jsonb) from public, anon, authenticated;
grant execute on function public.hotte_lecteurs_2026_rpc(text, jsonb) to service_role;
commit;
