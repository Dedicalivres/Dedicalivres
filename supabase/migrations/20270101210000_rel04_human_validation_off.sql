-- REL-04 candidate only. Deliberately disarmed. All operational RPCs service_role only.
begin;
create table private.rel04_state (
 id boolean primary key check(id), armed boolean not null default false,
 ever_armed boolean not null default false, history_floor bigint, armed_at timestamptz,
 armed_by uuid, active uuid, halted text, batch_limit integer not null default 1 check(batch_limit between 1 and 3)
);
insert into private.rel04_state(id) values(true);
create table private.rel04_excluded(job_id uuid primary key,event_id uuid);
create table private.rel04_excluded_events(event_id uuid primary key);
create table private.rel04_admission(
 job_id uuid primary key, event_id uuid not null, history_id bigint not null unique,
 event_hash text not null, job_hash text not null, admitted_at timestamptz not null default clock_timestamp()
);
create table private.rel04_batch(
 ticket uuid primary key, ids uuid[] not null check(cardinality(ids) between 1 and 3),
 phase text not null check(phase in ('reserved','preview_dispatching','preview_running','preview_passed','execute_dispatching','execute_running','complete','halted')),
 preview_run bigint, execute_run bigint, fingerprint text, head_sha text not null,
 updated_at timestamptz not null default clock_timestamp(), commit_sha text, incident text
);
create table private.rel04_log(
 id bigint generated always as identity primary key,ticket uuid, phase text not null,
 at timestamptz not null default clock_timestamp(), detail text
);
alter table private.rel04_state enable row level security;
alter table private.rel04_excluded enable row level security;
alter table private.rel04_excluded_events enable row level security;
alter table private.rel04_admission enable row level security;
alter table private.rel04_batch enable row level security;
alter table private.rel04_log enable row level security;
revoke all on private.rel04_state,private.rel04_excluded,private.rel04_excluded_events,private.rel04_admission,private.rel04_batch,private.rel04_log from public,anon,authenticated,service_role;

create function private.rel04_hash(x jsonb) returns text language sql immutable set search_path='' as
$$ select encode(sha256(convert_to(x::text,'UTF8')),'hex') $$;
revoke all on function private.rel04_hash(jsonb) from public,anon,authenticated,service_role;

-- Explicit human arm ONCE after all historical jobs have been inventoried. No rearm automatically.
create function public.rel04_arm(p_note text,p_limit integer default 1) returns void language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype;
begin
 if auth.uid() is null or not (select private.is_admin()) or length(btrim(coalesce(p_note,'')))<20 or p_limit is distinct from 1 then raise exception 'REL04_ADMIN_REVIEW_REQUIRED'; end if;
 lock table public.events in share row exclusive mode nowait;
 lock table public.event_publication_jobs in share row exclusive mode nowait;
 select * into s from private.rel04_state where id for update nowait;
 if s.ever_armed or s.active is not null or exists(select 1 from public.event_publication_jobs where status='RUNNING') then raise exception 'REL04_ARM_UNSAFE'; end if;
 if exists(select 1 from public.publication_canary_status() c where c.armed or c.halted) then raise exception 'REL04_CANARY_NOT_CLEAR'; end if;
 insert into private.rel04_excluded select id,target_event_id from public.event_publication_jobs;
 insert into private.rel04_excluded_events select id from public.events where validated is true and rejected is false;
 update private.rel04_state set armed=true,ever_armed=true,history_floor=(select coalesce(max(id),0) from private.event_moderation_history),armed_at=clock_timestamp(),armed_by=auth.uid(),batch_limit=p_limit where id;
 insert into private.rel04_log(phase,detail) values('armed',left(btrim(p_note),500));
end $$;
revoke all on function public.rel04_arm(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.rel04_arm(text,integer) to authenticated;

-- Deferred journal trigger: executes after queue trigger; only authenticated moderation UPDATE, never prevalidated INSERT.
-- Approval and exact job/content must originate in same transaction. An edit changes dispatch_token/hash and invalidates admission.
create function private.rel04_admit() returns trigger language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype; j public.event_publication_jobs%rowtype; e public.events%rowtype;
begin
 if new.decision<>'validate' or new.admin_id is null or new.new_validated is not true or new.new_rejected is not false then return new; end if;
 select * into s from private.rel04_state where id;
 if not s.armed or s.halted is not null or new.id<=s.history_floor or new.decided_at<s.armed_at then return new; end if;
 select * into e from public.events where id=new.event_id;
 if not found or e.validated is not true or e.rejected is not false or coalesce(e.registration_force_status,'')='annule' then return new; end if;
 if new.id<>(select max(id) from private.event_moderation_history where event_id=e.id) then return new; end if;
 select * into j from public.event_publication_jobs where target_event_id=e.id and event_id=e.id and status='PENDING';
 if not found or j.reason<>'validation' or j.attempt_count<>0 or j.batch_id is not null or j.commit_sha is not null or j.last_error is not null
    or j.requested_by is distinct from new.admin_id or j.requested_at is distinct from transaction_timestamp()
    or j.dispatch_token is null or exists(select 1 from private.rel04_excluded x where x.job_id=j.id or x.event_id=e.id)
    or exists(select 1 from private.rel04_excluded_events x where x.event_id=e.id)
    or exists(select 1 from public.event_publication_jobs x where x.target_event_id=e.id and x.id<>j.id) then return new; end if;
 insert into private.rel04_admission(job_id,event_id,history_id,event_hash,job_hash) values(j.id,e.id,new.id,private.rel04_hash(to_jsonb(e)),private.rel04_hash(to_jsonb(j))) on conflict do nothing;
 return new;
end $$;
revoke all on function private.rel04_admit() from public,anon,authenticated,service_role;
create constraint trigger rel04_admit_after_moderation after insert on private.event_moderation_history deferrable initially deferred for each row execute function private.rel04_admit();

create function private.rel04_eligible() returns setof public.event_publication_jobs language sql stable security definer set search_path='' as $$
 select j.* from private.rel04_admission a
 join public.event_publication_jobs j on j.id=a.job_id
 join public.events e on e.id=a.event_id
 join private.event_moderation_history h on h.id=a.history_id and h.event_id=e.id
 join private.rel04_state s on s.id
 where s.armed and s.halted is null and h.id>s.history_floor and h.decision='validate'
 and h.id=(select max(h2.id) from private.event_moderation_history h2 where h2.event_id=e.id)
 and h.admin_id=j.requested_by and j.reason='validation' and j.event_id=e.id and j.target_event_id=e.id
 and j.status='PENDING' and j.attempt_count=0 and j.batch_id is null and j.commit_sha is null and j.last_error is null
 and e.validated is true and e.rejected is false and coalesce(e.registration_force_status,'')<>'annule'
 and coalesce(e.end_date::date,e.start_date::date)>=(clock_timestamp() at time zone 'Europe/Paris')::date
 and a.event_hash=private.rel04_hash(to_jsonb(e)) and a.job_hash=private.rel04_hash(to_jsonb(j))
 and not exists(select 1 from private.rel04_excluded x where x.job_id=j.id or x.event_id=e.id)
 and not exists(select 1 from private.rel04_excluded_events x where x.event_id=e.id)
 and not exists(select 1 from public.event_publication_jobs x where x.target_event_id=e.id and x.id<>j.id)
$$;
revoke all on function private.rel04_eligible() from public,anon,authenticated,service_role;

create function public.rel04_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('armed',s.armed,'halted',s.halted,'batch_limit',s.batch_limit,
 'admissions_pending',(select count(*) from private.rel04_admission a join public.event_publication_jobs j on j.id=a.job_id where j.status='PENDING'),
 'eligible',(select count(*) from private.rel04_eligible()),'active',case when b.ticket is null then null else to_jsonb(b) end)
 from private.rel04_state s left join private.rel04_batch b on b.ticket=s.active where s.id
$$;
create function public.rel04_reserve(p_head text,p_excluded_events uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype; v_ids uuid[]; v_ticket uuid;
begin
 select * into s from private.rel04_state where id for update nowait;
 if not s.armed or s.halted is not null then return public.rel04_status(); end if;
 if s.active is not null then return public.rel04_status(); end if;
 if p_head !~ '^[a-f0-9]{40}$' or p_head is null or p_excluded_events is null then raise exception 'REL04_BAD_INPUT'; end if;
 if exists(select 1 from public.event_publication_jobs where status='RUNNING') then raise exception 'REL04_CONCURRENT'; end if;
 if exists(select 1 from public.publication_canary_status() c where c.armed or c.halted) then raise exception 'REL04_CANARY_NOT_CLEAR'; end if;
 select array_agg(id order by requested_at,id) into v_ids from (
 select id,requested_at from private.rel04_eligible()
 where not(target_event_id=any(p_excluded_events)) order by requested_at,id limit s.batch_limit
 ) selected;
 if coalesce(cardinality(v_ids),0)=0 then return public.rel04_status(); end if;
 v_ticket:=gen_random_uuid();
 insert into private.rel04_batch(ticket,ids,phase,head_sha) values(v_ticket,v_ids,'reserved',p_head);
 update private.rel04_state set active=v_ticket where id;
 insert into private.rel04_log(ticket,phase) values(v_ticket,'reserved');
 return public.rel04_status();
end $$;

-- Compare-and-swap checkpoints before each dispatch; ambiguous dispatch is never retried.
create function public.rel04_step(p_ticket uuid,p_from text,p_to text,p_run bigint default null,p_fingerprint text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype; b private.rel04_batch%rowtype;
begin
 select * into s from private.rel04_state where id for update nowait;
 if not s.armed or s.halted is not null or s.active is distinct from p_ticket then raise exception 'REL04_NOT_ACTIVE'; end if;
 select * into b from private.rel04_batch where ticket=p_ticket for update nowait;
 if b.phase is distinct from p_from then raise exception 'REL04_PHASE_CHANGED'; end if;
 if not ((p_from,p_to) in (('reserved','preview_dispatching'),('preview_running','preview_passed'),('preview_passed','execute_dispatching'),('preview_dispatching','preview_running'),('execute_dispatching','execute_running'))) then raise exception 'REL04_TRANSITION_INVALID'; end if;
 if p_to in ('preview_running','execute_running') and (p_run is null or p_run<=0 or p_run=b.preview_run or p_run=b.execute_run) then raise exception 'REL04_RUN_INVALID'; end if;
 if p_to='preview_passed' and (p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$') then raise exception 'REL04_FINGERPRINT_INVALID'; end if;
 if p_to in ('preview_dispatching','execute_dispatching') and
  (exists(select 1 from public.event_publication_jobs where status='RUNNING') or exists(select 1 from public.publication_canary_status() c where c.armed or c.halted) or (select count(*) from private.rel04_eligible() j where j.id=any(b.ids))<>cardinality(b.ids)) then raise exception 'REL04_ADMISSION_STALE'; end if;
 update private.rel04_batch set phase=p_to,updated_at=clock_timestamp(),
 preview_run=case when p_to='preview_running' then p_run else preview_run end,
 execute_run=case when p_to='execute_running' then p_run else execute_run end,
 fingerprint=case when p_to='preview_passed' then p_fingerprint else fingerprint end where ticket=p_ticket;
 insert into private.rel04_log(ticket,phase,detail) values(p_ticket,p_to,coalesce(p_run::text,p_fingerprint));
 return public.rel04_status();
end $$;

-- Only the attested child EXECUTE can claim. Keep event and queue snapshots locked through existing atomic RPC.
create function public.rel04_claim(p_ticket uuid,p_run bigint,p_fingerprint text,p_expected jsonb) returns setof public.event_publication_jobs
language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype; b private.rel04_batch%rowtype; n integer;
begin
 select * into s from private.rel04_state where id for update nowait;
 if not s.armed or s.halted is not null or s.active is distinct from p_ticket then raise exception 'REL04_NOT_ACTIVE'; end if;
 select * into b from private.rel04_batch where ticket=p_ticket for update nowait;
 if b.phase<>'execute_running' or b.execute_run is distinct from p_run or b.fingerprint is distinct from p_fingerprint then raise exception 'REL04_WRONG_RUN_OR_FINGERPRINT'; end if;
 if exists(select 1 from public.publication_canary_status() c where c.armed or c.halted) then raise exception 'REL04_CANARY_NOT_CLEAR'; end if;
 if jsonb_typeof(p_expected)<>'array' or jsonb_array_length(p_expected)<>cardinality(b.ids) or
 (select array_agg((value->>'id')::uuid order by ord) from jsonb_array_elements(p_expected) with ordinality t(value,ord)) is distinct from b.ids then raise exception 'REL04_WRONG_SCOPE'; end if;
 perform 1 from public.events e join private.rel04_admission a on a.event_id=e.id where a.job_id=any(b.ids) order by e.id for share of e nowait;
 perform 1 from public.event_publication_jobs j where j.id=any(b.ids) order by j.id for update nowait;
 select count(*) into n from private.rel04_eligible() j where j.id=any(b.ids);
 if n<>cardinality(b.ids) then raise exception 'REL04_ADMISSION_STALE'; end if;
 if (select count(*) from public.event_publication_jobs j join jsonb_array_elements(p_expected) x on j.id=(x->>'id')::uuid and to_jsonb(j)=x)<>n then raise exception 'REL04_JOB_STALE'; end if;
 return query select * from public.claim_event_publication_batch(p_expected,p_ticket);
 get diagnostics n=row_count;
 if n<>cardinality(b.ids) then raise exception 'REL04_CLAIM_COUNT'; end if;
 insert into private.rel04_log(ticket,phase,detail) values(p_ticket,'claimed',p_run::text);
end $$;

-- Service readback after all GitHub gates pass, matching proven HEAD and locked batch identity.
create function public.rel04_finish(p_ticket uuid,p_run bigint,p_sha text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype; b private.rel04_batch%rowtype; n integer;
begin
 select * into s from private.rel04_state where id for update nowait;
 if not s.armed or s.halted is not null or s.active is distinct from p_ticket or p_sha is null or p_sha !~ '^[a-f0-9]{40}$' then raise exception 'REL04_FINISH_INVALID'; end if;
 select * into b from private.rel04_batch where ticket=p_ticket for update nowait;
 if b.phase<>'execute_running' or b.execute_run is distinct from p_run then raise exception 'REL04_FINISH_WRONG_RUN'; end if;
 select count(*) into n from public.event_publication_jobs j join private.rel04_admission a on a.job_id=j.id join public.events e on e.id=a.event_id
 where j.id=any(b.ids) and j.batch_id=p_ticket and j.status='SUCCESS' and j.attempt_count=1 and j.commit_sha=p_sha
 and j.reason='validation' and j.event_id=e.id and j.target_event_id=e.id
 and e.validated is true and e.rejected is false and a.event_hash=private.rel04_hash(to_jsonb(e))
 and a.history_id=(select max(id) from private.event_moderation_history where event_id=e.id);
 if n<>cardinality(b.ids) or (select count(*) from public.event_publication_jobs where batch_id=p_ticket)<>n then raise exception 'REL04_READBACK_MISMATCH'; end if;
 update private.rel04_batch set phase='complete',commit_sha=p_sha,updated_at=clock_timestamp() where ticket=p_ticket;
 update private.rel04_state set active=null where id;
 insert into private.rel04_log(ticket,phase,detail) values(p_ticket,'complete',p_sha);
 return public.rel04_status();
end $$;

create function public.rel04_halt(p_ticket uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype;
begin
 select * into s from private.rel04_state where id for update nowait;
 if s.active is distinct from p_ticket or p_reason is null or length(btrim(p_reason))<3 then raise exception 'REL04_HALT_INVALID'; end if;
 update private.rel04_state set armed=false,halted=left(p_reason,200) where id;
 if p_ticket is not null then update private.rel04_batch set phase='halted',incident=left(p_reason,200),updated_at=clock_timestamp() where ticket=p_ticket; end if;
 insert into private.rel04_log(ticket,phase,detail) values(p_ticket,'halted',left(p_reason,200));
 return public.rel04_status();
end $$;

-- Explicit admin emergency stop. Does not cancel a running publisher or alter any job.
create function public.rel04_disarm(p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not (select private.is_admin()) or length(btrim(coalesce(p_note,'')))<20 then raise exception 'REL04_ADMIN_REVIEW_REQUIRED'; end if;
 perform public.rel04_halt((select active from private.rel04_state where id),'Arrêt administrateur : '||left(p_note,150));
end $$;
revoke all on function public.rel04_disarm(text) from public,anon,authenticated,service_role;
grant execute on function public.rel04_disarm(text) to authenticated;
-- Expansion after at least one proven publication and no active ticket.
create function public.rel04_set_limit(p_limit integer) returns void language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype;
begin
 if auth.uid() is null or not (select private.is_admin()) or p_limit is null or p_limit not between 1 and 3 then raise exception 'REL04_ADMIN_REVIEW_REQUIRED'; end if;
 select * into s from private.rel04_state where id for update nowait;
 if not s.armed or s.halted is not null or s.active is not null or not exists(select 1 from private.rel04_batch where phase='complete') then raise exception 'REL04_PILOT_REQUIRED'; end if;
 update private.rel04_state set batch_limit=p_limit where id;
 insert into private.rel04_log(phase,detail) values('limit_reviewed',p_limit::text);
end $$;
revoke all on function public.rel04_set_limit(integer) from public,anon,authenticated,service_role;
grant execute on function public.rel04_set_limit(integer) to authenticated;
-- No auto-retry after incident. Admin can resume only after checking exact Actions history,
-- no pending/running child, all actual effects reconciled. The incident batch is irrevocably excluded.
create function public.rel04_resume(p_ticket uuid,p_reviewed_run bigint,p_note text,p_lot_isolated boolean) returns void language plpgsql security definer set search_path='' as $$
declare s private.rel04_state%rowtype; b private.rel04_batch%rowtype;
begin
 if auth.uid() is null or not (select private.is_admin()) or p_reviewed_run is null or p_reviewed_run<=0
 or p_lot_isolated is not true or length(btrim(coalesce(p_note,'')))<30 then raise exception 'REL04_ADMIN_REVIEW_REQUIRED'; end if;
 select * into s from private.rel04_state where id for update nowait;
 if not s.ever_armed or s.armed or s.halted is null or s.active is distinct from p_ticket
 or exists(select 1 from public.event_publication_jobs where status='RUNNING') then raise exception 'REL04_REVIEW_UNSAFE'; end if;
 if s.active is not null then
  select * into b from private.rel04_batch where ticket=s.active for update nowait;
  if b.phase<>'halted' or p_reviewed_run<greatest(coalesce(b.preview_run,0),coalesce(b.execute_run,0)) then raise exception 'REL04_REVIEW_WRONG_RUN'; end if;
  insert into private.rel04_excluded select id,target_event_id from public.event_publication_jobs where id=any(b.ids) on conflict do nothing;
 end if;
 update private.rel04_state set armed=true,halted=null,active=null,batch_limit=1 where id;
 insert into private.rel04_log(ticket,phase,detail) values(p_ticket,'reviewed_resume',left(p_reviewed_run::text||': '||p_note,500));
end $$;
revoke all on function public.rel04_resume(uuid,bigint,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.rel04_resume(uuid,bigint,text,boolean) to authenticated;

revoke all on function public.rel04_status(),public.rel04_reserve(text,uuid[]),public.rel04_step(uuid,text,text,bigint,text),public.rel04_claim(uuid,bigint,text,jsonb),public.rel04_finish(uuid,bigint,text),public.rel04_halt(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rel04_status(),public.rel04_reserve(text,uuid[]),public.rel04_step(uuid,text,text,bigint,text),public.rel04_claim(uuid,bigint,text,jsonb),public.rel04_finish(uuid,bigint,text),public.rel04_halt(uuid,text) to service_role;
commit;

