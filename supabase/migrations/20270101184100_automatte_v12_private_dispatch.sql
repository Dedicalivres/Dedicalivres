-- CANDIDAT DE RECETTE. Activation OFF et budget non validé après migration.
begin;
create table private.automatte_v12_dispatch_settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  daily_cap integer not null default 2 check(daily_cap between 1 and 2),
  monthly_cap integer not null default 12 check(monthly_cap between 1 and 12),
  budget_month date check(budget_month is null or extract(day from budget_month)=1)
);
insert into private.automatte_v12_dispatch_settings(singleton) values(true);
create table private.automatte_v12_dispatch_jobs (
  ticket uuid primary key default gen_random_uuid(), actor uuid not null,
  phase text not null default 'preview' check(phase in ('preview','reserved','submitted','unknown','blocked','completed')),
  created_at timestamptz not null default now(), expires_at timestamptz not null default(now()+interval '5 minutes'),
  claimed_at timestamptz, changed_at timestamptz not null default now(),
  run_id bigint check(run_id between 1 and 9007199254740991),
  code text, conclusion text check(conclusion is null or conclusion in ('success','failure','cancelled','skipped','timed_out','action_required','neutral','stale','startup_failure')),
  check((phase='preview' and claimed_at is null and run_id is null) or
        (phase in ('reserved','unknown','blocked') and claimed_at is not null and run_id is null) or
        (phase in ('submitted','completed') and claimed_at is not null and run_id is not null)),
  check((phase='completed')=(conclusion is not null))
);
-- Un seul lot en vol, y compris si un appel GitHub a un résultat indéterminé.
create unique index automatte_v12_dispatch_single_flight on private.automatte_v12_dispatch_jobs ((true)) where phase in ('reserved','submitted','unknown');
create unique index automatte_v12_dispatch_run_unique on private.automatte_v12_dispatch_jobs (run_id) where run_id is not null;
create index automatte_v12_dispatch_claims on private.automatte_v12_dispatch_jobs (claimed_at) where claimed_at is not null;
create table private.automatte_v12_dispatch_journal (
  id bigint generated always as identity primary key,
  ticket uuid not null references private.automatte_v12_dispatch_jobs(ticket) on delete restrict,
  actor uuid not null, from_phase text, to_phase text not null, code text, run_id bigint,
  changed_at timestamptz not null default now()
);
alter table private.automatte_v12_dispatch_settings enable row level security;
alter table private.automatte_v12_dispatch_jobs enable row level security;
alter table private.automatte_v12_dispatch_journal enable row level security;
revoke all on private.automatte_v12_dispatch_settings,private.automatte_v12_dispatch_jobs,private.automatte_v12_dispatch_journal from public,anon,authenticated,service_role;
revoke all on sequence private.automatte_v12_dispatch_journal_id_seq from public,anon,authenticated,service_role;

-- Seul l'Edge Function vérifie le bearer utilisateur et appelle les RPC avec service_role.
-- L'UID est dérivé de /auth/v1/user, jamais du JSON utilisateur, et revérifié ici.
create function private.automatte_v12_assert_admin(p_actor uuid) returns void language plpgsql stable security definer set search_path='' as $$
begin
 if p_actor is null or not exists(select 1 from public.admin_users a where a.user_id=p_actor) then raise sqlstate 'PT403' using message='admin_required';end if;
end;$$;
revoke all on function private.automatte_v12_assert_admin(uuid) from public,anon,authenticated,service_role;

create function private.automatte_v12_public_job(p private.automatte_v12_dispatch_jobs) returns jsonb language sql immutable security invoker set search_path='' as $$
 select jsonb_build_object('ticket',p.ticket,'phase',p.phase,'claimed_at',p.claimed_at,'changed_at',p.changed_at,'run_id',p.run_id,'code',p.code,'conclusion',p.conclusion)
$$;
revoke all on function private.automatte_v12_public_job(private.automatte_v12_dispatch_jobs) from public,anon,authenticated,service_role;

create function public.v12_automatte_dispatch_status(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.automatte_v12_dispatch_settings%rowtype; j private.automatte_v12_dispatch_jobs%rowtype; m date:=date_trunc('month',now() at time zone 'UTC')::date; d date:=(now() at time zone 'UTC')::date; daily integer; monthly integer;
begin
 perform private.automatte_v12_assert_admin(p_actor);
 select * into s from private.automatte_v12_dispatch_settings where singleton;
 select count(*) into monthly from private.automatte_v12_dispatch_jobs where claimed_at >= (m::timestamp at time zone 'UTC');
 select count(*) into daily from private.automatte_v12_dispatch_jobs where claimed_at >= (d::timestamp at time zone 'UTC');
 select * into j from private.automatte_v12_dispatch_jobs where phase<>'preview' order by (phase in ('reserved','submitted','unknown')) desc,claimed_at desc,ticket limit 1;
 return jsonb_build_object('enabled',coalesce(s.enabled and s.budget_month=m,false),'daily_cap',s.daily_cap,'monthly_cap',s.monthly_cap,'daily_claims',daily,'monthly_claims',monthly,'job',case when j.ticket is null then null else private.automatte_v12_public_job(j) end);
end;$$;

create function public.v12_automatte_dispatch_preview(p_actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare st jsonb; j private.automatte_v12_dispatch_jobs%rowtype;
begin
 perform private.automatte_v12_assert_admin(p_actor);
 perform pg_catalog.pg_advisory_xact_lock(752027101);
 st:=public.v12_automatte_dispatch_status(p_actor);
 if st->>'enabled' is distinct from 'true' then raise sqlstate 'PT503' using message='gate_closed';end if;
 if st->'job'->>'phase' in ('reserved','submitted','unknown') then raise sqlstate 'PT409' using message='flight_in_progress';end if;
 if (st->>'daily_claims')::int >= (st->>'daily_cap')::int or (st->>'monthly_claims')::int >= (st->>'monthly_cap')::int then raise sqlstate 'PT429' using message='budget_exhausted';end if;
 if (select count(*) from private.automatte_v12_dispatch_jobs where actor=p_actor and created_at>=now()-interval '10 minutes')>=10 then raise sqlstate 'PT429' using message='preview_limit';end if;
 insert into private.automatte_v12_dispatch_jobs(actor) values(p_actor) returning * into j;
 insert into private.automatte_v12_dispatch_journal(ticket,actor,from_phase,to_phase) values(j.ticket,p_actor,null,'preview');
 return jsonb_build_object('ticket',j.ticket,'expires_at',j.expires_at,'daily_remaining',(st->>'daily_cap')::int-(st->>'daily_claims')::int,'monthly_remaining',(st->>'monthly_cap')::int-(st->>'monthly_claims')::int);
end;$$;

create function public.v12_automatte_dispatch_claim(p_actor uuid,p_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare st jsonb; j private.automatte_v12_dispatch_jobs%rowtype;
begin
 perform private.automatte_v12_assert_admin(p_actor);
 perform pg_catalog.pg_advisory_xact_lock(752027101);
 select * into j from private.automatte_v12_dispatch_jobs where ticket=p_ticket and actor=p_actor for update;
 if not found then raise sqlstate 'PT404' using message='ticket_absent';end if;
 if j.phase<>'preview' then return jsonb_build_object('claimed',false,'job',private.automatte_v12_public_job(j));end if;
 if j.expires_at<=clock_timestamp() then raise sqlstate 'PT409' using message='preview_expired';end if;
 st:=public.v12_automatte_dispatch_status(p_actor);
 if st->>'enabled' is distinct from 'true' then raise sqlstate 'PT503' using message='gate_closed';end if;
 if st->'job'->>'phase' in ('reserved','submitted','unknown') then raise sqlstate 'PT409' using message='flight_in_progress';end if;
 if (st->>'daily_claims')::int >= (st->>'daily_cap')::int or (st->>'monthly_claims')::int >= (st->>'monthly_cap')::int then raise sqlstate 'PT429' using message='budget_exhausted';end if;
 update private.automatte_v12_dispatch_jobs set phase='reserved',claimed_at=clock_timestamp(),changed_at=clock_timestamp() where ticket=j.ticket returning * into j;
 insert into private.automatte_v12_dispatch_journal(ticket,actor,from_phase,to_phase) values(j.ticket,p_actor,'preview','reserved');
 return jsonb_build_object('claimed',true,'job',private.automatte_v12_public_job(j),'monthly_cap',(st->>'monthly_cap')::int);
end;$$;

create function public.v12_automatte_dispatch_finish(p_actor uuid,p_ticket uuid,p_expected text,p_phase text,p_code text,p_run_id bigint default null,p_conclusion text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.automatte_v12_dispatch_jobs%rowtype;
begin
 perform private.automatte_v12_assert_admin(p_actor);
 perform pg_catalog.pg_advisory_xact_lock(752027101);
 select * into j from private.automatte_v12_dispatch_jobs where ticket=p_ticket for update;
 if not found or (p_expected='reserved' and j.actor is distinct from p_actor) then raise sqlstate 'PT404';end if;
 if j.phase is distinct from p_expected then raise sqlstate 'PT409' using message='phase_changed';end if;
 if p_expected='reserved' and p_phase='submitted' and p_code='github_confirmed' and p_run_id between 1 and 9007199254740991 and p_conclusion is null then
   update private.automatte_v12_dispatch_jobs set phase=p_phase,code=p_code,run_id=p_run_id,changed_at=clock_timestamp() where ticket=p_ticket returning * into j;
 elsif p_expected='reserved' and p_phase='blocked' and p_code in ('github_active','github_budget','github_precheck_unavailable','gate_closed','github_http_rejected') and p_run_id is null and p_conclusion is null then
   update private.automatte_v12_dispatch_jobs set phase=p_phase,code=p_code,changed_at=clock_timestamp() where ticket=p_ticket returning * into j;
 elsif p_expected='reserved' and p_phase='unknown' and p_code='dispatch_ambiguous' and p_run_id is null and p_conclusion is null then
   update private.automatte_v12_dispatch_jobs set phase=p_phase,code=p_code,changed_at=clock_timestamp() where ticket=p_ticket returning * into j;
 elsif p_expected='submitted' and p_phase='completed' and p_code='github_complete' and p_run_id=j.run_id and p_conclusion in ('success','failure','cancelled','skipped','timed_out','action_required','neutral','stale','startup_failure') then
   update private.automatte_v12_dispatch_jobs set phase=p_phase,code=p_code,conclusion=p_conclusion,changed_at=clock_timestamp() where ticket=p_ticket returning * into j;
 else raise sqlstate 'PT422' using message='transition_denied';end if;
 insert into private.automatte_v12_dispatch_journal(ticket,actor,from_phase,to_phase,code,run_id) values(j.ticket,p_actor,p_expected,j.phase,j.code,j.run_id);
 return private.automatte_v12_public_job(j);
end;$$;

revoke all on function public.v12_automatte_dispatch_status(uuid),public.v12_automatte_dispatch_preview(uuid),public.v12_automatte_dispatch_claim(uuid,uuid),public.v12_automatte_dispatch_finish(uuid,uuid,text,text,text,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.v12_automatte_dispatch_status(uuid),public.v12_automatte_dispatch_preview(uuid),public.v12_automatte_dispatch_claim(uuid,uuid),public.v12_automatte_dispatch_finish(uuid,uuid,text,text,text,bigint,text) to service_role;
commit;
